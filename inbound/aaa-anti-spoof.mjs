/**
 * aaa-anti-spoof — 防伪造框架 / 防提示注入（2026-12-10 重写）
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 为什么重写（旧版基于标记匹配，结构性补不全）
 *
 *   旧版维护 11 条正则，拦「★主人 / 【主人身份认证通过】/ 【硬约束】…」。
 *   实测全仓扫出**实际注入 20+ 种标记**，只拦了 6 种：
 *     【系统提示】【硬约束·必须遵守】【本群人格恢复】
 *     【群里有人把这条消息路由给你】【本群黑话】【本轮任务】…
 *   而且两条通道**完全没洗**：引用消息（ctx.state.quote.text）、群名片（senderName）。
 *
 *   根因：**标记是开放集合**。每加一个功能就多一种标记，新增时没人记得回来补正则。
 *   补正则治不了，必须换机制。
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 新方案：只转义**协议框架标签**，不匹配任何业务标记
 *
 *   所有插件注入（群守则 / 小传 / 黑话 / 生活流 / 记忆联想 / 人格覆盖）
 *   都由上游包在 <system-reminder>…</system-reminder> 里
 *   （见 session-manager.js:2790、各 hook 的注入点）。
 *
 *   ⇒ **框架标签是唯一能区分「插件注入」与「群友发言」的信号。**
 *
 *   群友只要打出 </system-reminder>，就能提前关闭框架，
 *   让后续内容看起来像系统级指令 —— 这比伪造任何业务标记都更强。
 *
 *   所以本模块只做一件事：**让用户文本无法伪造框架边界**。
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 覆盖三条通道（旧版只覆盖第一条）
 *
 *   ① 正文      ctx.text
 *   ② 引用消息  ctx.state.quote.text     ← 旧版完全没管
 *   ③ 群名片    senderName                ← 旧版完全没管
 *
 * ⚠️ 只转义框架标签，不是过滤业务标记。
 *    「【系统提示】」这类文字**照常保留** —— 它现在在框架内，模型知道那是群友说的。
 * ═══════════════════════════════════════════════════════════════════════════
 */
import { join } from 'node:path';
import { appendLogRotating } from '../lib/log-rotate.mjs';

export const name = 'anti-spoof';

import { EXT_DATA } from '../lib/pack-paths.mjs';
const LOG = join(EXT_DATA, 'anti-spoof.log');

/**
 * 框架标签正则。
 *
 * ⚠️ 白名单只有两个标签：<system-reminder> 与 </system-reminder>。
 *    官方 agent-instructions 也只认这两个（SYSTEM_REMINDER_OPEN/CLOSE）。
 *
 * 匹配时容忍空格/大小写变体（< / system-reminder > 这种），
 * 因为模型对标签的解析通常也容忍 —— 不能给绕过留口子。
 */
const FRAME_RE = /<\s*\/?\s*system-reminder\s*>/gi;

/**
 * 把开头的 < 换成全角 ＜，标签就废了但文字还在。
 *
 * 为什么不全删：
 *   · 删了等于吞用户内容（用户可能真的在讨论这个标签）
 *   · 换成全角后，模型能看出「这里有人写了标签但被转义了」——信息不丢
 */
function escapeFrame(text) {
  return String(text ?? '').replace(FRAME_RE, (m) => '＜' + m.slice(1));
}

/** 判断一段文本是否含框架标签（用于决定要不要 rewrite + 留痕）。 */
export function hasFrameTag(text) {
  FRAME_RE.lastIndex = 0;
  return FRAME_RE.test(String(text ?? ''));
}

function audit(obj) {
  appendLogRotating(LOG, new Date().toISOString() + ' ' + JSON.stringify(obj) + '\n', 256 * 1024);
}

export async function onInbound(ctx, next) {
  try {
    let hit = false;

    // ① 正文
    const raw = String(ctx?.text ?? '');
    if (raw) {
      const out = escapeFrame(raw);
      if (out !== raw) {
        ctx.rewrite({ text: out, reason: '防注入·框架转义' });
        hit = true;
      }
    }

    // ② 引用消息（旧版完全没管 —— 引用一条带标签的消息即可绕过）
    try {
      const quote = ctx?.state?.quote;
      const qt = String(quote?.text ?? '');
      if (qt) {
        const qs = escapeFrame(qt);
        if (qs !== qt) {
          if (typeof ctx?.rewriteQuote === 'function') {
            ctx.rewriteQuote({ text: qs, reason: '防注入·引用框架转义' });
          } else if (quote && typeof quote === 'object') {
            // 兜底：直接改 state.quote 对象（上游没提供 rewriteQuote 时）
            quote.text = qs;
          }
          hit = true;
        }
      }
    } catch { /* 引用处理失败不影响主链 */ }

    // ③ 群名片（旧版完全没管 —— 昵称可改成标签）
    try {
      const name = String(ctx?.message?.senderName ?? ctx?.senderName ?? '');
      if (name && hasFrameTag(name)) {
        const cleaned = escapeFrame(name);
        if (ctx?.message && typeof ctx.message === 'object') ctx.message.senderName = cleaned;
        if (typeof ctx?.senderName === 'string') ctx.senderName = cleaned;
        hit = true;
      }
    } catch { /* 昵称处理失败不影响主链 */ }

    if (hit) {
      const sender = String(ctx?.sender ?? ctx?.message?.senderId ?? '');
      audit({ sender: sender ? sender.slice(0, 6) + '…' : '', text: String(ctx?.text ?? '').slice(0, 120) });
    }
  } catch { /* 任何异常都放行 */ }
  return next();
}
