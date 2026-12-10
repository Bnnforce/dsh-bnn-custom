/**
 * plugin-bridge — 扩展包调插件能力的唯一入口
 *
 * 背景：2026-12-10 起，玩法/积分/结缘/抽奖/黑话这些算法的「唯一实现」在 dsh-bnnbot。
 * 扩展包命令与卡片改成先问插件，拿不到再回落本地实现（保证插件没装时功能不瘫）。
 *
 * 纪律：
 *   · 只读 globalThis，不 import 插件（跨包路径耦合会断）
 *   · 拿不到返回 null，调用方自己决定回落
 *
 * @module bnn-custom/pure/plugin-bridge
 */

const SYMBOL = Symbol.for('bnnbot.admin.v1');

/**
 * 取插件能力层。
 *
 * @returns {object|null}
 */
export function caps() {
  try {
    const b = globalThis[SYMBOL];
    return b && b.caps ? b.caps : null;
  } catch {
    return null;
  }
}

/**
 * 取任务/路径桥（面板用不到，扩展包可能要用）。
 *
 * @returns {object|null}
 */
export function admin() {
  try {
    const b = globalThis[SYMBOL];
    return b && b.tasks ? b : null;
  } catch {
    return null;
  }
}

export default { caps, admin };
