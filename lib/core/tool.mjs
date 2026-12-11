/**
 * core/tool — 统一扩展工具定义（唯一入口）
 *
 * 之前 16 个工具各写一套：
 *   export default { name, expose, description, inputSchema, async run(args, env) }
 * 返回契约也不统一（有的 {ok,msg}，有的直接返回字符串，有的抛异常）。
 *
 * 现在统一：
 *   export default defineTool({ name, description, schema, run(args, env) })
 *
 * 自动获得：
 *   · 返回值规整：字符串 → {ok:true,msg}
 *   · 异常 → {ok:false,msg}（宿主不会看到栈）
 *   · expose 默认 'qq'
 */

/**
 * @param {object} spec
 * @param {string} spec.name
 * @param {string} [spec.description]
 * @param {object} [spec.schema] 入参声明
 * @param {string} [spec.expose]
 * @param {(args:object, env:object)=>any} spec.run
 */
export function defineTool(spec) {
  if (!spec.name) throw new Error('defineTool 需要 name');
  if (typeof spec.run !== 'function') throw new Error('defineTool 需要 run(args, env)');

  return {
    name: spec.name,
    expose: spec.expose || 'qq',
    description: spec.description || '',
    inputSchema: spec.schema || {},
    async run(args = {}, env = {}) {
      try {
        const out = await spec.run(args || {}, env || {});
        if (out && typeof out === 'object' && 'ok' in out) return out;
        if (typeof out === 'string') return { ok: true, msg: out };
        return { ok: true, msg: '', data: out };
      } catch (e) {
        return { ok: false, msg: (e instanceof Error ? e.message : String(e)) };
      }
    },
  };
}
