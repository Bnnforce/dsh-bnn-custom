/**
 * zzz-event-bridge — 把群消息投递给 dsh-bnnbot 的事件总线
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 定位：**只投递，不写数据**
 *
 * 以前的写法是每个能力各接一次、各自找目录、各自处理并发。现在统一成：
 *   扩展包 emit 一次 → 插件内部分发 → 各 handler 写自己的数据。
 *
 * 加新能力不用改这里，改插件（`lib/events/index.js` 加一行）。
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 保命件
 *
 *   · 插件没装/没启用（globalThis 上没桥）→ 静默跳过，**不报错、不拦消息**
 *   · 投递失败 → 吞掉，绝不让它影响消息主流程
 *   · **不 await**：投递是旁路，不能拖慢消息处理（写盘慢也不该卡住回复）
 *   · 只投群消息（c2c 没有对应的数据类，投了也会被总线拒）
 *
 * @module bnn-custom/inbound/zzz-event-bridge
 */

export const name = 'zzz-event-bridge';

const BRIDGE = Symbol.for('bnnbot.events.v1');

/** 取桥；插件没装时返回 null。 */
function bridge() {
  try {
    const b = globalThis[BRIDGE];
    return b && typeof b.emit === 'function' ? b : null;
  } catch {
    return null;
  }
}

/**
 * 从 inbound ctx 里抽事件 payload。
 *
 * ctx 形状参照 `inbound/zz-current-sender.mjs`（同包内已验证的取法）。
 *
 * @param {object} ctx
 * @returns {null|{groupId:string, senderId:string, senderName:string, text:string, ts:number, kind:string, msgId:string}}
 */
export function buildMessagePayload(ctx) {
  try {
    const m = ctx?.message ?? {};
    const scope = String(ctx?.scope ?? (m.kind === 'group' ? 'group' : 'c2c'));
    if (scope !== 'group') return null;

    const groupId = String(m.groupOpenid ?? ctx?.replyTarget?.targetId ?? '');
    const senderId = String(m.senderId ?? ctx?.sender ?? '');
    if (!groupId || !senderId) return null;

    return {
      groupId,
      senderId,
      senderName: String(m.senderName ?? ctx?.senderName ?? ''),
      text: String(ctx?.text ?? ''),
      ts: Date.now(),
      kind: 'text',
      msgId: String(m.messageId ?? m.message_id ?? ''),
    };
  } catch {
    return null;
  }
}

/**
 * 投递一条消息事件（导出以便测试）。
 *
 * @param {object} ctx
 * @returns {Promise<void>}
 */
export async function emitMessage(ctx) {
  const b = bridge();
  if (!b) return;
  const payload = buildMessagePayload(ctx);
  if (!payload) return;
  try {
    await b.emit('message', payload);
  } catch { /* 投递失败不影响消息处理 */ }
}

/**
 * inbound 中间件：投递后立刻放行，不 await。
 *
 * @param {object} ctx
 * @param {Function} next
 */
export async function onInbound(ctx, next) {
  const p = emitMessage(ctx);
  if (p && typeof p.catch === 'function') p.catch(() => {});
  return next();
}
