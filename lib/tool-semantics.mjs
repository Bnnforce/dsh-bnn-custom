/**
 * tool-semantics — 工具语义分级表（2026-12-10 新增）
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 为什么需要这张表
 *
 *   旧 risk-review 只判「bash 命令」和「文件路径」——
 *   它不知道 group_kick 和 memory_query 有什么区别，因为两者都不带路径。
 *   于是「工具级风险」只能靠名单（OWNER_ONLY / HEAVY_FOR_GUEST）硬编码，
 *   而名单是**按身份**切的，不是**按风险**切的。
 *
 *   主人 2026-12-10 要求：「放开任何工具，但她要自己判断行为安不安全」。
 *   ⇒ 需要一个「这个工具本质会造成什么后果」的客观描述，
 *     策略层据此裁决，而不是按「谁在用」裁决。
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 两个维度
 *
 *   effect（效果）：
 *     read       只读，不改任何东西
 *     write      写本地数据，可恢复
 *     exec       执行命令，后果取决于命令内容
 *     broadcast  对外发送，别人会看到
 *     irreversible 不可撤回（踢人/删数据/重启）
 *     destructive  会破坏系统（装插件/重载）
 *
 *   scope（影响范围）：
 *     self   只影响她自己
 *     group  影响本群
 *     people 影响具体的人
 *     system 影响整个 bot / 系统
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 判定规则：effect × scope → 风险档
 *
 *   read + 任何           → safe
 *   write + self/system   → safe（写自己地盘）
 *   write + group/people  → audit
 *   exec + 任何           → high（交给命令内容审查）
 *   broadcast + 任何      → audit
 *   irreversible          → high（放行但留痕，除非命中硬禁令）
 *   destructive           → block
 * ═══════════════════════════════════════════════════════════════════════════
 */

/** 效果枚举。 */
export const EFFECT = Object.freeze({
  READ: 'read',
  WRITE: 'write',
  EXEC: 'exec',
  BROADCAST: 'broadcast',
  IRREVERSIBLE: 'irreversible',
  DESTRUCTIVE: 'destructive',
});

/** 影响范围枚举。 */
export const SCOPE = Object.freeze({
  SELF: 'self',
  GROUP: 'group',
  PEOPLE: 'people',
  SYSTEM: 'system',
});

/**
 * 工具语义表。
 *
 * ⚠️ 未列出的工具按「read + self」处理（安全默认）——
 *   因为新增工具通常是查询类，且如果它真危险，risk-review 的路径/命令审查仍会兜。
 */
export const TOOL_SEMANTICS = Object.freeze({
  // ══ 只读类 ══════════════════════════════════════════════════════════════
  read: { effect: EFFECT.READ, scope: SCOPE.SELF },
  glob: { effect: EFFECT.READ, scope: SCOPE.SELF },
  grep: { effect: EFFECT.READ, scope: SCOPE.SELF },
  read_image: { effect: EFFECT.READ, scope: SCOPE.SELF },
  memory_query: { effect: EFFECT.READ, scope: SCOPE.GROUP },
  group_history: { effect: EFFECT.READ, scope: SCOPE.GROUP },
  group_members: { effect: EFFECT.READ, scope: SCOPE.GROUP },
  person_memo_read: { effect: EFFECT.READ, scope: SCOPE.GROUP },
  her_slang: { effect: EFFECT.READ, scope: SCOPE.SELF },
  her_taste: { effect: EFFECT.READ, scope: SCOPE.SELF },
  her_diary: { effect: EFFECT.READ, scope: SCOPE.SELF },
  work_fact: { effect: EFFECT.READ, scope: SCOPE.SELF },
  bing_search: { effect: EFFECT.READ, scope: SCOPE.SELF },
  bili_watch: { effect: EFFECT.READ, scope: SCOPE.SELF },
  session_search: { effect: EFFECT.READ, scope: SCOPE.SELF },
  sessions_list: { effect: EFFECT.READ, scope: SCOPE.SELF },
  session_list: { effect: EFFECT.READ, scope: SCOPE.SELF },
  list_agents: { effect: EFFECT.READ, scope: SCOPE.SELF },
  context_memo: { effect: EFFECT.READ, scope: SCOPE.SELF },   // 读写自己的备忘，风险极低

  // ══ 写本地数据（可恢复）══════════════════════════════════════════════════
  write: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  edit: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  str_replace_editor: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  todo_write: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  present: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  schedule_create: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  schedule_edit: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  session_create: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  session_wake: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  context_compact: { effect: EFFECT.WRITE, scope: SCOPE.SELF },
  qq_memory: { effect: EFFECT.WRITE, scope: SCOPE.SELF },

  // ══ 执行命令 ═══════════════════════════════════════════════════════════
  bash: { effect: EFFECT.EXEC, scope: SCOPE.SYSTEM },
  shell: { effect: EFFECT.EXEC, scope: SCOPE.SYSTEM },
  pwsh: { effect: EFFECT.EXEC, scope: SCOPE.SYSTEM },
  terminal_send: { effect: EFFECT.EXEC, scope: SCOPE.SYSTEM },
  android_root_exec: { effect: EFFECT.EXEC, scope: SCOPE.SYSTEM },

  // ══ 对外发送（别人会看到）════════════════════════════════════════════════
  send_media: { effect: EFFECT.BROADCAST, scope: SCOPE.GROUP },
  send_md3: { effect: EFFECT.BROADCAST, scope: SCOPE.GROUP },
  reply_gate: { effect: EFFECT.BROADCAST, scope: SCOPE.GROUP },
  broadcast_send: { effect: EFFECT.BROADCAST, scope: SCOPE.PEOPLE },
  target_group: { effect: EFFECT.BROADCAST, scope: SCOPE.GROUP },
  qq_send: { effect: EFFECT.BROADCAST, scope: SCOPE.GROUP },
  session_send: { effect: EFFECT.BROADCAST, scope: SCOPE.PEOPLE },
  sticker_tag: { effect: EFFECT.BROADCAST, scope: SCOPE.SELF },

  // ══ 不可撤回（影响具体的人）══════════════════════════════════════════════
  group_kick: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.PEOPLE },
  group_recall: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.GROUP },
  recall_message: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.GROUP },
  group_mute_member: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.PEOPLE },
  group_approve_join: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.PEOPLE },
  group_join_auto: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.PEOPLE },
  delete: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.SELF },
  remove: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.SELF },
  self_restart: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.SYSTEM },
  schedule_cancel: { effect: EFFECT.IRREVERSIBLE, scope: SCOPE.SELF },

  // ══ 破坏系统 ═══════════════════════════════════════════════════════════
  plugin_manager: { effect: EFFECT.DESTRUCTIVE, scope: SCOPE.SYSTEM },
  dshmarketplace_install: { effect: EFFECT.DESTRUCTIVE, scope: SCOPE.SYSTEM },
  tools_reload: { effect: EFFECT.DESTRUCTIVE, scope: SCOPE.SYSTEM },
  context_drop: { effect: EFFECT.DESTRUCTIVE, scope: SCOPE.SELF },   // 丢上下文=失忆
});

/** 默认语义（未列出的工具）。 */
const DEFAULT_SEMANTICS = { effect: EFFECT.READ, scope: SCOPE.SELF };

/**
 * 取某工具的语义。
 * @param {string} name
 * @returns {{effect:string, scope:string}}
 */
export function semanticsOf(name) {
  return TOOL_SEMANTICS[String(name || '')] || DEFAULT_SEMANTICS;
}

/**
 * 语义 → 基础风险档。
 *
 * ⚠️ 这只是**工具级**的粗判。具体调用内容（bash 命令、文件路径）
 *   还要过 risk-review 的精细审查 —— 两者取**更严**的那个。
 *
 * @param {string} name
 * @returns {{level:'safe'|'high'|'block', reasons:string[]}}
 */
export function baseRiskOf(name) {
  const { effect, scope } = semanticsOf(name);

  if (effect === EFFECT.DESTRUCTIVE) {
    return { level: 'block', reasons: ['这个工具会破坏系统（' + name + '）'] };
  }
  if (effect === EFFECT.READ) {
    return { level: 'safe', reasons: [] };
  }
  if (effect === EFFECT.EXEC) {
    return { level: 'high', reasons: ['执行命令，需看具体内容'] };
  }
  if (effect === EFFECT.IRREVERSIBLE) {
    const reason = scope === SCOPE.PEOPLE ? '影响具体的人，不可撤回' : '不可撤回的操作';
    return { level: 'high', reasons: [reason] };
  }
  if (effect === EFFECT.BROADCAST) {
    return { level: 'high', reasons: ['对外发送，别人会看到'] };
  }
  if (effect === EFFECT.WRITE) {
    return { level: scope === SCOPE.SELF ? 'safe' : 'high', reasons: scope === SCOPE.SELF ? [] : ['写他人数据'] };
  }
  return { level: 'safe', reasons: [] };
}

export default { EFFECT, SCOPE, TOOL_SEMANTICS, semanticsOf, baseRiskOf };
