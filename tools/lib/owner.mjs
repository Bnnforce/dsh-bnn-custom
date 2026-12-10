/**
 * owner.mjs — 扩展工具侧的主人判定（2026-12-10 简化）
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 为什么简化：上游已有完整的主人机制，我们不再自己算
 *
 *   @zaofan/dsh-qqbot 提供：
 *     · 配置   groupAdmin.owners openid 白名单（dist/config.js:282）
 *     · 入站   ctx.isOwner getter，按 senderOf 现算（ext-inbound-context.js:711）
 *     · 命令   ownerOnlyAuth()，白名单为空时 fail-closed（commands/auth.js:21）
 *     · 工具   env.user.isOwner / env.isOwner / env.owners（ext-capabilities.js:105）
 *
 *   1.13.49 专门修了「user.isOwner 恒 false」的 bug（原读的是不存在的 config.owners），
 *   报文里明确要求「依赖过恒 false 的扩展要跟着改」。
 *
 *   ⇒ 我们再自己比一遍白名单就是**重复计算**：
 *     两套口径分叉时会互相打架，而维护两套的成本纯属浪费。
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 唯一保留的兜底：白名单**未加载**时
 *
 *   如果 groupAdmin.owners 是空数组（用户没配），上游的 ownerOnlyAuth 是 fail-closed
 *   （拒绝并提示去配）。工具侧我们保持 fail-open（放行）—— 与各工具原有行为一致，
 *   因为「没配主人」和「不是主人」是两件事，前者不该把所有人锁死。
 * ═══════════════════════════════════════════════════════════════════════════
 */

/** 当前调用者是不是主人。只读上游给的布尔值，不再自己比白名单。 */
export function isOwnerEnv(env) {
  for (const v of [env?.isOwner, env?.user?.isOwner, env?.caps?.user?.isOwner]) {
    if (v === true) return true;
  }
  return false;
}

/** 取主人 openid 列表（仅用于判断「白名单是否已配置」）。 */
export function ownersOf(env) {
  const out = [];
  try {
    const mgr = env?.manager;
    const configured = mgr?.config?.groupAdmin?.owners;
    if (Array.isArray(configured)) out.push(...configured.map(String));
    if (Array.isArray(env?.owners)) out.push(...env.owners.map(String));
    if (Array.isArray(env?.caps?.owners)) out.push(...env.caps.owners.map(String));
  } catch { /* 配置读不到就按未加载处理 */ }
  return [...new Set(out.filter(Boolean))];
}

/**
 * 「QQ 会话里只有主人能调用」的统一门禁。
 * @returns {null | {ok:false, msg:string}} null = 放行
 */
export function ownerOnlyInQQ(env) {
  const scope = String(env?.peer?.scope ?? '');
  if (scope !== 'group' && scope !== 'c2c') return null;   // 非 QQ 会话放行
  if (ownersOf(env).length === 0) return null;             // 白名单未配置 → fail-open
  if (isOwnerEnv(env)) return null;
  return { ok: false, msg: '你还没有该权限哦' };
}
