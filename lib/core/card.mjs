/**
 * core/card — 统一卡片写入（唯一入口）
 *
 * 之前 10 个 botplay 模块各自包一层 setCard()，参数还不一样。
 * 现在统一从这里取。
 */
export { writeCard, FALLBACK_BUTTONS, DEFAULT_BUTTONS_PER_ROW } from '../pure/card-write.mjs';

/** 常用按钮构造（统一 style / botAction）。 */
export function btn(id, label, style = 1) {
  return { id, label, style, botAction: { type: 'reply_text', text: '' } };
}

/** 积分玩法互跳按钮（签到/排行榜等复用）。 */
export const POINTS_NAV = Object.freeze([
  btn('go:fortune', '🎴 抽签'),
  btn('go:rps', '✊ 猜拳'),
  btn('go:dice', '🎲 骰子'),
  btn('go:pairing', '💞 结缘'),
  btn('go:board', '📊 排行榜'),
]);

/**
 * 卡片写入（botplay 统一入口，别再各写一份）。
 *
 * @param {object} ctx
 * @param {string} text
 * @param {Array} [buttons]
 * @param {number} [perRow] 每行按钮数，默认 3
 */
export function setCard(ctx, text, buttons = [], perRow = 3) {
  return writeCard(ctx, text, buttons, { buttonsPerRow: perRow });
}

/**
 * 取底层卡片对象（需要动态按钮时用）。
 * 统一入口：不要在业务里直接写 `ctx.card()`。
 */
export function cardOf(ctx) {
  return ctx.card();
}
