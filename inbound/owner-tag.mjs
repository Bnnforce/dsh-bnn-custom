/**
 * owner-tag — 给主人的消息打「★主人」标记（2026-10-18）
 *
 * 2026-12-10 简化：**删掉自建的 owner 判定**，直接用上游 ctx.isOwner。
 *
 *   上游 @zaofan/dsh-qqbot 已提供完整的主人机制：
 *     · 配置   groupAdmin.owners 白名单（dist/config.js:282）
 *     · 入站   ctx.isOwner getter，按 senderOf 现算（ext-inbound-context.js:711）
 *     · 命令   ownerOnlyAuth()，白名单为空时 fail-closed（commands/auth.js:21）
 *     · 工具   env.user.isOwner / env.isOwner / env.owners（ext-capabilities.js:105）
 *   且 1.13.49 专门修了「isOwner 恒 false」的 bug，注释要求「依赖过恒 false 的扩展要跟着改」。
 *
 *   ⇒ 我们再自己比白名单就是**重复计算**，且两套口径分叉时会打架。
 *
 * 做法：命中 ctx.isOwner → 正文开头加一行「★主人」。
 *  - 只加一次（已有标记不重复加）
 *  - 私聊、群聊都生效
 *  - 纯图片消息也加（正文为空时只留标记，身份照样能认）
 *  - 斜杠命令不加前缀（加了就不再以 / 开头，命令解析不到）
 */
export const name = 'owner-tag';

const MARK = '★主人';

/** 消息开头的 @ 标记（可能连续多个） */
const MENTION_PREFIX = /^(\s*<@[^>]+>)+\s*/;

export async function onInbound(ctx, next) {
  try {
    if (ctx.isOwner === true) {
      const text = String(ctx.text ?? '');
      const stripped = text.replace(MENTION_PREFIX, '').trimStart();
      // ⚠️ 斜杠命令必须保持「以 / 开头」：
      //   ① 不加 ★主人 前缀；② 顺手剥掉 @ 前缀（"@bot /cmd" 否则也解析不到）
      const cmdText = stripped.replace(/^／/, '/');
      if (cmdText.startsWith('/')) {
        if (stripped !== text) ctx.rewrite({ text: cmdText, reason: '命令去 @ 前缀/全角斜杠归一' });
      } else if (!text.startsWith(MARK)) {
        ctx.rewrite({ text: text ? MARK + '\n' + text : MARK, reason: '主人身份标记' });
      }
    }
  } catch {
    /* 标记失败不影响消息 */
  }
  return next();
}
