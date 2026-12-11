/**
 * core/reply — 统一回复出口（唯一入口）
 *
 * 为什么收口（2026-12-11 一体化重构）：
 *   之前 8 个命令各自复制了一份完全相同的 say()，改一处要改八处。
 *   现在只有这里一份。
 *
 * 铁律：
 *   · 返回 '' 表示「已经通过别的通道发出去了」
 *   · 返回非空字符串表示「请宿主发这条文本」
 *   · 绝不返回 undefined（命令通道会静默）
 */

/** 发 markdown；失败则把原文交给宿主当文本发。 */
export async function reply(ctx, md) {
  const text = String(md ?? '');
  if (!text) return '';
  const caps = ctx?.caps ?? ctx;
  if (typeof caps?.markdown === 'function') {
    try {
      const ok = await caps.markdown(text);
      if (ok) return '';
    } catch { /* 落到返回文本 */ }
  }
  return text;
}

/**
 * 发 botplay 卡片；卡片不可用则退回文本。
 *
 * @param {object} ctx
 * @param {string} eventId botplay 事件 id
 * @param {string} [fallbackMd] 卡片失败时的文本
 */
export async function replyCard(ctx, eventId, fallbackMd) {
  const { triggerCard } = await import('../card-bridge.mjs');
  const err = await triggerCard(ctx, eventId);
  if (!err) return '';                       // 卡片已发
  if (fallbackMd) return reply(ctx, fallbackMd);
  return reply(ctx, err);                    // 把「卡片不可用」的人话发出去
}

/** 全角/半角无关的「这不是给我看的」快速返回。 */
export function quiet() {
  return '';
}
