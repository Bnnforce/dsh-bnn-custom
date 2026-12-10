/**
 * aaa-command-owner-gate — 插件自带斜杠命令只允许主人本人执行（2026-10-25）
 *
 * 2026-12-10：判定改用上游 ctx.isOwner，不再自己比白名单。
 * 另：owner-mode（主人暗号）已删除，本文件不再涉及代行身份。
 *
 * - 只拦插件 buildCommandList() 的自带命令；扩展指令（/来张图、/周报、/猜拳…）不拦。
 * - 非主人发内置命令：回一句人格化拒绝，不执行、不进 AI。
 */
export const name = 'command-owner-gate';

const BUILTIN = new Set([
  // dist/commands/buildCommandList() 的实际名字/别名
  'bot-reset', 'bot-clear', 'bot-new', 'new', 'preset', 'presets',
  'bot-model', 'model', 'bot-status', 'outmode',
  'permission', 'perm', '权限', '答', 'ans', 'botplay', 'inject',
  'bot-restart', 'bot-exit', 'bot-ping', 'bot-version', 'bot-stop',
  'tools-reload', 'bot-help',
  // 扩展命令里属于会话管理/跨会话权限的，也只允许主人
  '会话列表', 'sessionlist', 'sessions',
  '唤醒', 'wake', 'huanxing',
  '子会话', 'subsession',
]);

function commandName(text) {
  let s = String(text ?? '').replace(/[\u200b\u200c\u200d\ufeff]/g, '').trimStart();
  for (let i = 0; i < 5; i++) {
    const before = s;
    s = s
      .replace(/^★主人\s*/u, '')
      .replace(/^(?:<@[^>]+>|@[^\s]+)\s*/u, '')
      .replace(/^／/, '/')
      .trimStart();
    if (s === before) break;
  }
  if (!s.startsWith('/')) return '';
  const m = /^\/([^\s/]+)/.exec(s);
  return m ? m[1].toLowerCase() : '';
}

export async function onInbound(ctx, next) {
  try {
    const scope = String(ctx?.scope ?? '');
    if (scope !== 'group' && scope !== 'c2c') return next();
    const name = commandName(ctx?.text);
    if (!name) return next();
    if (!BUILTIN.has(name)) return next(); // 扩展指令不拦
    if (ctx?.isOwner === true) return next(); // 只放行主人本人

    // 命令道失败**必须告知**，不能静默（聊天道静默是对的，命令道静默是错的）
    try {
      const say = typeof ctx?.emit === 'function'
        ? ctx.emit.bind(ctx)
        : (typeof ctx?.send === 'function' ? ctx.send.bind(ctx) : null);
      if (say) {
        await say('这个我可做不了主哦。');
      } else {
        await ctx?.annihilate?.({ reason: '非主人使用内置指令 /' + name, ownerAck: false });
      }
    } catch { /* 投递失败也不放行 */ }
    return; // 不执行、不进 AI
  } catch { /* ignore */ }
  return next();
}
