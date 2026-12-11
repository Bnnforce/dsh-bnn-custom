/**
 * core/command — 统一命令定义（唯一入口）
 *
 * 之前每个命令自己写：
 *   export default { name, description, usage, async handler(ctx) { ... } }
 * 且错误处理各写各的（有的没 try/catch，异常直接冒泡 ⇒ 宿主静默）。
 *
 * 现在统一：
 *   export default defineCommand({ name, description, usage, run(ctx) { ... } })
 *
 * 自动获得：
 *   · 异常兜底（一定给用户一句话，不留静默）
 *   · 返回值规整（undefined → 空串，避免宿主忽略）
 */
import { reply } from './reply.mjs';

/**
 * @param {object} spec
 * @param {string|string[]} spec.name
 * @param {string} [spec.description]
 * @param {string} [spec.usage]
 * @param {(ctx:object)=>any} spec.run
 * @returns {object}
 */
export function defineCommand(spec) {
  const name = spec.name;
  if (!name) throw new Error('defineCommand 需要 name');
  if (typeof spec.run !== 'function') throw new Error('defineCommand 需要 run(ctx)');

  return {
    name,
    description: spec.description || '',
    usage: spec.usage || '',
    async handler(ctx) {
      try {
        const out = await spec.run(ctx);
        if (out === undefined || out === null) return '';
        return out;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return reply(ctx, '命令出错了：' + msg);
      }
    },
  };
}
