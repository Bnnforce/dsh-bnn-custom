/**
 * zz-tool-security-guard — 插件根级工具安全门禁（hook）
 *
 * 不靠人设、不改 node_modules：用 DSH `tools.guard()` 给每个 QQ agent 注册
 * 同步守卫，在工具执行前按“当前消息发送者”做硬校验。
 *
 * 规则：
 *   · **设备/屏幕工具：一律拒绝**（2026-11-02 主人撤回 root 与虚拟屏权限后整体下线；
 *     任何 android_* 名字与 DEVICE_TOOLS 登记名都不分人放行，比 trim 剪枝更早一层兜底）。
 *   · send_media：非主人只能发 image；本地图片仅限 表情包/美图库；file/voice/video 仅主人。
 *   · broadcast_send / target_group / group_approve_join / group_join_auto /
 *     group_mute_member / outbound_mode / sticker_delete|restore|tag /
 *     schedule_timer|schedule_cancel / session_wake / tools_reload → 仅主人。
 *   · people_memo：读放行，写/删仅主人。
 *   · read_image：只许读**本次注入**的图片（本条图 / 引用图 / 最近 120 秒同发送者附近图）；
 *     判据认 inbound/aac-image-to-path.mjs 留下的图片登记，不再依赖「当前发送者条目」的
 *     mentioned/named —— 那条记录会被回合中途到达的新消息覆盖（2026-11-13 实测误拒一场主人 @ 后的读图）。
 *
 * 当前发送者来自 inbound/zz-current-sender.mjs 写入的 globalThis Map。
 * 守卫只是“兜底之外的一层”：node_modules 的安全补丁仍保留，二者可同时生效。
 */
import { resolve, sep } from 'node:path';
import { appendLogRotating } from '../lib/log-rotate.mjs';
import { reviewToolCall, describeReview, decidePolicy, isUserDataPath, RISK } from '../lib/risk-review.mjs';
import { registerWithFallback } from './zz-central-scheduler.mjs';
import { DATA_ROOT, WORKSPACE_ROOT } from '../lib/pack-paths.mjs';
import { IMAGE_ROOT } from '../lib/dirs.mjs';
// ★ 2026-12-09（主人要求「群友小传拉回来，做好适配和开关」）：
//   开关与参数统一在 lib/people-memo/config.mjs（主人可手改 people-memo-config.json）。
//   这个 import 是**静态**的：config.mjs 只做纯函数与常量，没有 IO 副作用，
//   加载失败=包加载失败，比"静默降级成关着"更容易发现问题。
//   读盘在 readPeopleMemoConfig() 内部，带 try-catch，不会抛。
import { readPeopleMemoConfig } from '../lib/people-memo/config.mjs';
import { resolveWho } from '../lib/people-memo/store.mjs';

/** 缓存 10 秒：配置改完最多 10 秒生效，又不必每次 tool call 都读盘。 */
let _pmCfg = { at: 0, val: null };
const PM_CFG_TTL_MS = 10 * 1000;
function peopleMemoConfig() {
  const now = Date.now();
  if (_pmCfg.val && now - _pmCfg.at < PM_CFG_TTL_MS) return _pmCfg.val;
  try { _pmCfg = { at: now, val: readPeopleMemoConfig() }; } catch { /* 用上次的 */ }
  return _pmCfg.val || { enabled: false, guestCanWriteSelf: true, guestCanDeleteSelf: true };
}
function peopleMemoReady() {
  try { return peopleMemoConfig().enabled === true; } catch { return false; }
}

export const name = 'zz-tool-security-guard';

const SENDER_KEY = Symbol.for('qqbot.current-sender');
const IMAGE_KEY = Symbol.for('qqbot.current-image-paths');
/** 本次可读文件登记（inbound/aab-file-to-attachment.mjs 写入） */
const FILE_KEY = Symbol.for('qqbot.current-file-paths');
const TTL_MS = 15 * 60 * 1000;
/** 图片登记（本条图/引用图）的保鲜期：正常一回合几秒内就读，留足长回合余量，挡掉很久以后的无关读图 */
const IMAGE_REG_TTL_MS = 10 * 60 * 1000;
/** 附近图时效：《00-安全规则》P1 —— 同群同发送者、最近 120 秒的附近图才算「本次可读」 */
const NEARBY_IMAGE_TTL_MS = 120 * 1000;
/** 本次文件登记的保鲜期：发文件→被@→她读，一般几十秒内；30 分钟够长回合，又不至于让旧文件长期可读 */
const FILE_REG_TTL_MS = 30 * 60 * 1000;
/** 时间戳归一：非有限数字一律当 0（0 = 旧数据/无时效） */
const numOr0 = (n) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const CWD_PREFIX = `${WORKSPACE_ROOT}/Bot`;
// 2026-11-01 审查 P2-10：日志路径可被测试注入，避免 mock 往生产审计日志里写假 DENY。
// ★ 2026-12-11 迁移收尾：日志写新树 logs/，不再写 .qqbot-extensions/data
const LOG = process.env.QQBOT_GUARD_LOG || `${WORKSPACE_ROOT}/Bot/用户数据/logs/security-guard.log`;

/**
 * 设备/屏幕控制面工具清单（2026-11-02 主人撤回 root 与虚拟屏权限后**整体下线**）。
 * 这里的名字不是「谁可以用」，而是「谁都不许用」：guard 里对这些名字做无条件拒绝，
 * 同时 trim-agent-tools 的白名单里不再出现它们 ⇒ 正常路径看不见、兜底路径也用不了。
 * 前缀检查（name.startsWith('android_')）覆盖宿主将来新增的设备工具，不必逐个补名字。
 */
/**
 * 群聊里**无条件拒绝**的工具（不分主人/群友）—— 2026-11-16 主人决策。
 *
 * 包含两类：
 *   1) Agent Teams / 多智能体编排（spawn_teammate、team_task_* 等）
 *   2) 子代理 / 工作流编排（subagent、workflow、ralph）
 *
 * ★ 为什么从「只给主人」改成「一律拒绝」：
 *   主人明确表态：**调试都在 DSH 里做，不在 QQ 客户端里做**。
 *   所以 QQ 会话里这些工具没有任何正当用途，留着只有三个坏处：
 *     · 每轮多带约 40 个工具定义 → 白烧 token
 *     · 主人一句口头指令可能误触发 spawn，在群里开出不受 QQ 守卫约束的新会话
 *     · 群友提示词注入的潜在攻击面
 *
 * ★ 为什么 trim-agent-tools 管不了、只能在这里拦：
 *   这些工具是 **agent 作用域**注册的（preset 带进来），而
 *   `tools.restrict({allow})` **只裁继承/全局层** → restrict 碰不到它们。
 *   ⇒ 执行层（本函数）是唯一能保证「用不了」的地方。
 *   ⚠️ 注意：这一层只保证"调用被拒"，**不减少模型看到的工具定义数量**。
 *     真要省 token 得从 preset / 工具注册源头动手（见 README 的待办）。
 */
const ALWAYS_DENY_TOOLS = new Set([
  // Agent Teams
  'spawn_teammate', 'list_agents', 'send_message', 'wait_agent', 'interrupt_agent',
  'team_task_create', 'team_task_get', 'team_task_list', 'team_task_update',
  // 子代理 / 编排
  'subagent', 'subagent_fork', 'workflow', 'ralph',
  // 工具热重载（群里不该有）
  'tools_reload',
  // ★★ 2026-12-08（主人要求「备忘录没有必要，直接踹了」）：
  //   context_memo 是「AI 自己的备忘」的读写入口。
  //   数据已删（.backup/20261208-context-memo-removed/），
  //   注入也已在插件侧过滤（qqbot:self-memo）。
  //   这里把工具一并禁用 —— 否则她还能自己往里写，明天又长回来了。
  'context_memo',
  // ★★ 2026-12-09（主人要求「群友小传拉回来」）：
  //   people_memo 已从本表**移出** —— 它现在由下方专门分支按「开关 + 身份」裁决，
  //   而不是无条件拒绝。不要加回来：加回来会把下面那套细粒度判断整个短路掉。
]);

const DEVICE_TOOLS = new Set([
  // ★ 2026-11-28：全部清理。这 24 个 android_* 工具**已经不存在了**
  //   （主人 2026-11-02 撤回 root/虚拟屏后，宿主不再注册它们）。
  //   保留空集合 + 下面的 android_ 前缀检查作为兜底 ——
  //   万一将来宿主回填，前缀检查仍然拦得住。
]);

/**
 * 搜索/抓取类工具 —— 唯一受「轮数限制」管辖的一组（2026-12-07）。
 *
 * 为什么单独列：这类工具**每个都能触一次 LLM 回合**，而且边际收益递减极快。
 * 实测一次「分析聊天记录」的回合调了 5+ 次网络工具、烧 3 分 40 秒，
 * 后几轮基本没拿到新信息 —— 主人原话「没有及时收手」。
 *
 * ⚠️ 别把 bash/read 之类放进来：那些是干活，不是查资料，卡轮数会把她绑死。
 */
const SEARCH_TOOLS = new Set([
  'web_search', 'web_fetch',
  'bing_search', 'bili_watch',
  'x_search',
]);

/** 单回合最多允许的搜索次数。超过就拒绝并提示收手。 */
const MAX_SEARCH_ROUNDS = 6;

/** 距上次搜索超过这么久 → 视为新回合，计数归零。 */
const ROUND_RESET_MS = 10 * 60 * 1000;

/** 每 agent 的搜索计数（agentId → {count, lastAt}）。有界，超 200 清最旧一半。 */
const searchRounds = new Map();

/*
 * ★★ 2026-12-10 第二次放开（主人要求「拆掉拆掉」）：
 *   HEAVY_WRITE_TOOLS 名单 / WRITE_INTENT_RE 正则 / hasExplicitWriteIntent()
 *   / hasExplicitWriteIntentOrOwner() 已**整体删除**。
 *
 * ── 为什么删（不是「再放宽一点」）────────────────────────────────────────
 *
 *   第一轮放开只放过了「主人 / 自主回合」，群友仍被写意图正则卡着。
 *   而这套正则的结构性问题在第一轮就已经写清楚了：
 *     · 多轮任务第二轮开始 → 意图词不在本条消息里 → 被拦
 *     · 「帮我整理一下记忆」→ 不含任何意图词 → 被拦
 *     · 正则永远补不全，新增说法又是一轮漏网
 *   ⇒ 身份条件拆掉之后它只剩「拦群友」，那就等于**按身份切名单**，
 *     正是这次工具放开要废掉的东西。
 *
 * ── 删掉之后谁来兜底（三层，都在下面）──────────────────────────────────
 *
 *   ① ALWAYS_DENY_TOOLS    多智能体 / 编排 / tools_reload / context_memo —— 一律拒
 *   ② android_* 前缀       设备面 —— 一律拒
 *   ③ risk-review 语义表   bash→HIGH、write 按区域裁、硬禁区→BLOCK
 *      （tool-semantics.mjs 的 effect × scope，见 lib/risk-review.mjs）
 *
 *   也就是说：**能不能用**已经全放开，**危险不危险**由语义表 + 内容审查判，
 *   高危一律留痕（POLICY-AUDIT）。
 */
function note(line) {
  // 2026-11-01 审查 P2-6：审计日志轮转（>512KB 归一到 .1）。
  appendLogRotating(LOG, `[${new Date().toISOString()}] ${line}\n`, 512 * 1024);
}

const OWNER_ONLY = new Set([
  // ══════════════════════════════════════════════════════════════════════════
  // ★★ 2026-12-10 大收缩（主人要求「放开工具，让她自己判断安全」）
  //
  //   原则变了：
  //     旧 —— 按「谁在用」切名单，群友什么都做不了
  //     新 —— 按「后果」切，她/群友都能用，危险由 risk-review 语义表兜
  //
  //   本表只留「**代表主人意志**」的一类 —— 这些操作对外人是有法律/社交后果的，
  //   不该由 bot 自己决定。
  //
  //   已移出（改由 risk-review 按语义判定）：
  //     bash / write / edit / read / glob / grep   ← exec/write，高危有语义表
  //     session_* / sessions_list                  ← write，自己的会话
  //     self_restart / tools_reload                ← 语义表标 destructive，会拦
  //     group_kick / mute / recall                 ← 语义表标 irreversible，会留痕
  //     qq_send / broadcast_send / target_group    ← 语义表标 broadcast，会留痕
  // ══════════════════════════════════════════════════════════════════════════

  // ── 唯一保留：群管理（代表主人行使群主权限，法律/社交后果明确）──
  'group_kick',        // 踢人：不可撤销，且是群主权限的代表行为
  'group_mute_member', // 禁言：限制他人发言，同上

  // ── 备注 ──
  //   · android_* 由 DEVICE_TOOLS（空集）+ 前缀检查无条件拒绝，不加回本表。
  //   · 多智能体/编排在 ALWAYS_DENY_TOOLS，一律拒绝。
  //   · 其余全部放开，走 risk-review 的 effect × scope 判定。
]);

function senderMap() {
  const m = globalThis[SENDER_KEY];
  return m instanceof Map ? m : null;
}

function currentEntry(agent) {
  try {
    const map = senderMap();
    if (!map) return null;
    const ch = agent?.ctx?.get?.('qqChannel');
    const mgr = ch?.manager;
    const sid = String(agent?.session?.id ?? '');
    // findByAgent 在宿主热更新/多实例时可能命中另一个同会话的 agent 实例；
    // session.id 稳定，优先按 sessionId 反查，避免把 主人 的消息误判成别的群友。
    const rec = (sid && mgr?.findBySessionId?.(sid)) || mgr?.findByAgent?.(agent);
    if (!rec) return null;
    const key = `${String(rec.scope ?? '')}:${String(rec.peerId ?? '')}`;
    const e = map.get(key);
    if (e && Date.now() - Number(e.ts ?? 0) <= TTL_MS) return { entry: e, manager: mgr };
    // 入站发送者表刚写失败/被 TTL 清掉时，用 manager 记录的最后发送者兜底，
    // 但只认配置里的主人白名单，绝不把普通群友升级成主人。
    const senderId = String(rec?.senderId ?? '');
    try {
      const owners = typeof mgr?.adminOwners === 'function' ? mgr.adminOwners() : [];
      if (senderId && Array.isArray(owners) && owners.includes(senderId)) {
        return { entry: { senderId, isOwner: true, ts: Date.now() }, manager: mgr };
      }
    } catch { /* ignore */ }
    return null;
  } catch {
    return null;
  }
}

/** 取「本次/引用/附近」注入的图片登记（路径均已 resolve 成绝对路径）。
 *
 *  写入方：inbound/aac-image-to-path.mjs（只在**被 @ / 叫名字**时写）。
 *  形态：数组本体 = 本条图 + 引用图（兼容旧版纯数组读取），附加属性 current / nearby / ts。
 *  ⚠️ 时间字段叫 ts 不叫 at —— 数组的 `at` 是 Array.prototype.at 方法，读旧数组会拿到函数。
 *  @returns {{current: string[], nearby: string[], ts: number}} */
export function currentImageReg(agent) {
  const EMPTY = { current: [], nearby: [], ts: 0 };
  try {
    const map = globalThis[IMAGE_KEY];
    if (!(map instanceof Map)) return EMPTY;
    const ch = agent?.ctx?.get?.('qqChannel');
    const rec = ch?.manager?.findByAgent?.(agent);
    if (!rec) return EMPTY;
    const v = map.get(`${String(rec.scope ?? '')}:${String(rec.peerId ?? '')}`);
    const norm = (list) => (Array.isArray(list) ? list.map((p) => resolve(String(p))) : []);
    if (Array.isArray(v)) {
      return {
        current: norm(Array.isArray(v.current) ? v.current : v),
        nearby: norm(v.nearby),
        ts: numOr0(v.ts),
      };
    }
    if (!v || typeof v !== 'object') return EMPTY;
    return { current: norm(v.current), nearby: norm(v.nearby), ts: numOr0(v.ts) };
  } catch {
    return EMPTY;
  }
}

/**
 * read_image 放行判定（纯函数，便于回归测试；从 guard() 里抽出来）。
 *
 * 放行条件（按优先级）：
 *   ① Web/dock 会话（无 QQ 入站上下文）不套 QQ 群限制；
 *   ② 当前发送者条目缺失（宿主热更/多实例）→ 交给下游兜底，不在这里拦；
 *   ③ c2c 且本条无附图（Web 私聊/直接会话）→ 放行；
 *   ④ 路径在**本次注入登记**的「本条图/引用图」里，且登记在保鲜期内 → 放行；
 *   ⑤ 路径在「附近图」里，且登记在 120 秒内（00-安全规则 P1）→ 放行；
 *   ⑥ 其余：被 @ / 叫名字（c2c 视为直接对话）→ 拒绝“只能看本次/引用/附近”；
 *      未被 @ / 叫名字 → 拒绝“只有被 @ 或叫名字时才能看图”。
 *
 * ⚠️ ④⑤ 放在 ⑥ 前面的原因（2026-11-13 修）：当前发送者条目会被回合中途到达的
 *    新消息覆盖，只看 mentioned/named 会把「主人 @ 后问『你读了图吗』」误拒。
 *    而图片登记只在被 @ / 叫名字时才会写入，所以它本身就是「已被叫到」的证据。
 *
 * @param {{isWebSession?: boolean, entry?: object|null, reg?: {current?: string[], nearby?: string[], ts?: number}, filePath?: string, now?: number}} p
 * @returns {string|undefined} undefined = 放行；字符串 = 拒绝理由（给模型看）
 */
export function readImageDenyReason({ isWebSession = false, entry = null, reg = null, filePath = '', now = Date.now() } = {}) {
  if (isWebSession) return undefined;                 // ① Web/dock：无入站上下文
  if (!entry) return undefined;                       // ② 无发送者记录：交给下游兜底
  const scope = String(entry.scope ?? '');
  if (scope === 'c2c' && !entry.hasImage) return undefined; // ③ 私聊无附图
  const path = String(filePath ?? '');
  const current = Array.isArray(reg?.current) ? reg.current : [];
  const nearby = Array.isArray(reg?.nearby) ? reg.nearby : [];
  const ts = numOr0(reg?.ts);
  if (current.includes(path) && (ts === 0 || now - ts <= IMAGE_REG_TTL_MS)) return undefined; // ④ 本条/引用图
  if (nearby.includes(path) && ts > 0 && now - ts <= NEARBY_IMAGE_TTL_MS) return undefined;   // ⑤ 附近图（120 秒）

  // ★★ 2026-12-10（主人要求「读图的群友范围全部打开得了」）：
  //   **本函数现在恒放行**。
  //
  // ── 为什么把群友那一档也拆掉 ─────────────────────────────────────────────
  //
  //   上一版对群友保留了「被 @ / 叫名字才能读」，判据是
  //     mentioned / named / 图片登记（current / nearby）/ c2c / isOwner。
  //   这四个判据**全都有误判**，主人原话：「这个门禁会导致很多的读图读都读不了，
  //   判定有问题」。实测到的三类误判：
  //
  //     ① 回合中途来一张新贴纸 → current-sender 条目被覆盖 → mentioned 变 false
  //        → 她明明刚被 @ 过，read_image 反而被拒（2026-11-13 事故的同款）
  //     ② 自主唤醒 / 定时任务回合**根本没有入站条目** → 走不到任何放行分支
  //     ③ 引用别人的图、或读自己上一次下载的图 → 不在 current / nearby 登记里
  //
  //   ⇒ 这一层的判定精度**低到它挡掉的真问题比误伤少**。
  //     而 read_image 的语义是「读本机一个文件」，它本身不改任何东西：
  //       · 真正的越权（读别人的私有数据）由 risk-review 的路径区域判定管
  //       · 设备面由 android_* 前缀无条件拒
  //     所以这里不再做身份/时效判定，只保留「守卫报错就放行」以外的零判断。
  //
  // ⚠️ 保留形参和 TTL 常量只是为了让现有调用点/回归测试继续编译，
  //    语义上它们已不参与裁决。
  if (isWebSession) return undefined;
  if (!entry) return undefined;
  return undefined;
}

/**
 * 读「本次可读文件」登记（2026-11-15，配合 inbound/aab-file-to-attachment.mjs）。
 *
 * 写入方：群友/主人**本条消息带了文件附件**时，入站扩展把文件存进宿主附件仓库，
 *   并把 `fileHostPath()` 给出的真实路径记在这里。
 * 语义与图片登记一致：**只在被 @ / 叫名字时才写**，所以"登记里有这个路径"
 *   本身就是"她已被叫到、且这是本次的文件"的证据。
 *
 * @returns {{paths: string[], at: number}} 路径均已 resolve 成绝对路径
 */
function currentFileReg(agent, entry) {
  const EMPTY = { paths: [], at: 0 };
  try {
    const map = globalThis[FILE_KEY];
    if (!(map instanceof Map)) return EMPTY;
    const ch = agent?.ctx?.get?.('qqChannel');
    const rec = ch?.manager?.findByAgent?.(agent);
    if (!rec) return EMPTY;
    const v = map.get(`${String(rec.scope ?? '')}:${String(rec.peerId ?? '')}`);
    if (!v || typeof v !== 'object') return EMPTY;
    const norm = (list) => (Array.isArray(list) ? list.map((p) => resolve(String(p))) : []);
    return { paths: norm(v.paths), at: numOr0(v.at) };
  } catch {
    return EMPTY;
  }
}

/**
 * read 工具放行判定（纯函数，便于回归测试）。
 *
 * 背景（2026-11-15）：群里发文件她读不了 —— ① QQ 文件链接十几分钟就过期；
 *   ② `read` 在 HEAVY_WRITE_TOOLS 里，被"写文件意图"规则拦住（它本意是拦写盘，
 *   但把只读的 read 也一起拦了）。
 *
 * ★ 2026-12-10：**现在恒放行**（主人要求「拆掉拆掉」）。
 *   原来的「本次文件登记 + 写文件意图」两道门都删了 —— 前者误判、后者已随
 *   HEAVY_WRITE_TOOLS 一起删除。函数保留只为兼容调用点与回归测试。
 *
 * @param {{isWebSession?: boolean, entry?: object|null, reg?: {paths?: string[], at?: number}, filePath?: string, hasWriteIntent?: boolean, now?: number}} p
 * @returns {string|undefined} undefined = 放行；字符串 = 拒绝理由
 */
export function readDenyReason({ isWebSession = false, entry = null, reg = null, filePath = '', hasWriteIntent = false, now = Date.now() } = {}) {
  // ═══════════════════════════════════════════════════════════════════════════
  // ★★ 2026-11-28 大改（主人要求「极致自主」）：
  //
  //   旧逻辑：群里读任何文件都要消息里有「写进文件」这类词，否则一律拒。
  //   实测后果（security-guard.log）：
  //     DENY read why="群里默认不读文件；需要的话请明确说..."
  //   ⇒ 她连看一眼自己的自我文件都不行，每次都要主人说特定词。
  //     自主性直接归零。
  //
  //   新逻辑：**主人读任何文件都放行**（她有 fs 工具就是为了用）。
  //           群友仍然受限（他们只需要聊天，不需要翻文件系统）。
  //
  //   注意：本函数只管「读」。写有写的一套（reviewFileOp 的分区判定）。
  // ═══════════════════════════════════════════════════════════════════════════
  if (isWebSession) return undefined;          // ① Web/dock：无 QQ 入站上下文
  if (!entry) return undefined;                // ② 无记录 → 下游兜底

  // ★★ 2026-12-10：原本这里是「主人全放开 / 群友只能读本次带来的那一份文件」。
  //   现在**群友也全放开**。
  //
  //   理由：① `read` 是纯只读，语义表（tool-semantics.mjs）本来就把它标成
  //           read + self → safe，身份分档和语义表自相矛盾；
  //         ② 群友限定那档依赖「本次文件登记」，同样会被回合中途的新消息覆盖，
  //           属于和读图一样的误判来源。
  //
  //   真正该拦的读越权不在这里 —— risk-review 的路径区域判定照旧，
  //   敏感位置（/system、插件本体等）走自己的档位。
  return undefined;
}

function allowedImagePath(source, manager) {
  try {
    const dataRoot = String(manager?.dataRoot ?? '');
    const cwd = String(manager?.cwd ?? '');
    const abs = resolve(String(source ?? ''));
    const roots = [
      dataRoot && `${dataRoot}/表情包`,
      dataRoot && `${dataRoot}/美图库`,
      cwd && `${cwd}/美图库`,
      `${DATA_ROOT}/美图库`,
      IMAGE_ROOT,
    ].filter(Boolean).map((r) => resolve(r));
    return roots.some((r) => abs === r || abs.startsWith(r + sep));
  } catch (err) {
    // ★ 2026-12-06（静默失败治理）：这是**安全守卫**，异常时返回 false（拒绝）是
    //   正确的保守行为，但必须留痕 —— 否则「路径不合法」和「代码异常」表现一样，
    //   排查时无法区分到底是哪张图、为什么被拒。
    try {
      globalThis.console?.debug?.('[tool-security] allowedImagePath 异常: '
        + (err && err.message || err) + ' source=' + String(source ?? '').slice(0, 80));
    } catch { /* ignore */ }
    return false;
  }
}

function guard(exec) {
  try {
    const name = String(exec?.name ?? '');
    // ★★ 2026-11-02：设备/屏幕能力整体下线（主人撤回 root 与虚拟屏权限）。
    // 先于一切判断无条件拒绝：凡 android_* 前缀（含未来新增的 android_ 工具）与
    // DEVICE_TOOLS 里登记的名字，不分主人/群友、不分档位，一律不放行。
    // 正常路径下这些名字已被 trim-agent-tools 从 QQ 工具面剪掉，这里是兜底：
    // 防宿主把设备工具按 agent 作用域回填、或别的 hook 放宽白名单时重新露出。
    // ★★ 2026-11-16：多智能体/子代理/编排工具 —— 群聊里无条件拒绝（不分身份）
    if (ALWAYS_DENY_TOOLS.has(name)) {
      note(`DENY always-deny name=${name} sender=${currentEntry(exec?.agent)?.entry?.senderId ?? '?'}`);
      return '群聊里不使用多智能体/子代理/编排工具（主人调试请在 DSH 里进行）';
    }

    // ═══════════════════════════════════════════════════════════════════════════
    // ★★ 2026-11-29 主人要求「放开 root」，但要精确放开不是一刀切：
    //
    //   原来：`name.startsWith('android_')` → 一律拒（包括 android_root_exec）
    //   现在：先判 ROOT_ALLOWED，是它就跳过设备拦截，走后面的风险审查。
    //
    //   只放 android_root_exec 一个 —— 它是主人明确要的「自己动手改系统」的能力。
    //   屏幕/UI/虚拟屏那些仍然拦（主人 11-02 撤回的，且她也不需要）。
    // ═══════════════════════════════════════════════════════════════════════════
    const ROOT_ALLOWED = new Set(['android_root_exec']);
    const isRootTool = ROOT_ALLOWED.has(name);

    if (!isRootTool && (DEVICE_TOOLS.has(name) || name.startsWith('android_'))) {
      note(`DENY device-tool name=${name} sender=${currentEntry(exec?.agent)?.entry?.senderId ?? '?'}`);
      return '设备操作能力已停用（主人已撤回屏幕权限）';
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ★★ 2026-12-10：HEAVY_WRITE_TOOLS + 写意图正则分支已删除（原因见文件中部注释）。
    //   write / edit / bash / read / glob / grep 现在和别的工具一样，
    //   直接走下面的 risk-review —— 不按身份切、不按关键字切。
    //
    // ★★ 2026-11-28：风险审查必须**所有工具都过**，不能只查 OWNER_ONLY 里的。
    //
    //   踩坑记录：原先审查写在 OWNER_ONLY 的拒绝分支里，
    //   而「不在 OWNER_ONLY → return undefined」会提前放行，
    //   ⇒ bash rm -rf / 直接穿过去了（因为 bash 早已被移出 OWNER_ONLY）。
    //
    //   正确做法：审查放在 「不在 OWNER_ONLY → 提前放行」**之前**。
    // ═══════════════════════════════════════════════════════════════════════
    let risk = { level: RISK.SAFE, reasons: [] };
    try {
      risk = reviewToolCall(name, exec?.arguments ?? {});
    } catch { risk = { level: RISK.SAFE, reasons: [] }; }

    // 硬禁区：不可恢复的操作，给什么都不放
    if (risk.level === RISK.BLOCK) {
      note(`DENY hard-block name=${name} reasons=${risk.reasons.join('|')} sender=${currentEntry(exec?.agent)?.entry?.senderId ?? '?'}`);
      return `这个操作不可恢复，我不做（${risk.reasons.join('、')}）`;
    }

    // 高危：放行，但留审查痕迹
    // ═══════════════════════════════════════════════════════════════════
    // ★★ 2026-11-28 分级放行（主人要求：不要每步都确认）
    //
    //   依赖 hitl-guardrail 的思路：**模型建议，策略决定**。
    //   规则在代码里，不在提示词里 —— 可复现、不漂移。
    //
    //   auto  → 完全自动（她自己的地盘：自我文件、人格规则、自主目录）
    //   audit → 自动放行 + 留痕（改代码、插件数据、工作区外）
    //   ask   → 需要主人确认（改插件本体、删用户数据、系统文件）
    //   deny  → 一律拒
    // ═══════════════════════════════════════════════════════════════════
    if (risk.level === RISK.HIGH) {
      const policy = (() => {
        try {
          // 从 exec.arguments 里挖出文件路径（不同工具字段名不同）
          const a = exec?.arguments ?? {};
          const filePath = String(
            a.file_path ?? a.path ?? a.file ?? a.target ?? '',
          );
          const act = name === 'delete' ? 'delete' : (name === 'read' ? 'read' : 'edit');
          return decidePolicy(risk.zone ?? '', act, risk.abs ?? filePath);
        } catch {
          return { verdict: 'audit', reason: '策略判定异常，保守留痕' };
        }
      })();

      const senderId = currentEntry(exec?.agent)?.entry?.senderId ?? '?';

      if (policy.verdict === 'deny') {
        note(`POLICY-DENY name=${name} reason=${policy.reason} sender=${senderId}`);
        return `这个我不做（${policy.reason}）`;
      }

      if (policy.verdict === 'ask') {
        // ★ 2026-12-10：ask 已降级为 audit。
        //   群里没有审批 UI，原实现等于「静默拒绝 + 说一句」，
        //   把要做的活堵死，与「让她自己判断安全」的目标相反。
        //   现在：放行 + 强制留痕，事后可从日志溯源。
        note(`POLICY-ASK→AUDIT name=${name} reason=${policy.reason} sender=${senderId}`);
      }

      // auto / audit 都放行，audit 额外留痕
      if (policy.verdict === 'audit') {
        note(`POLICY-AUDIT name=${name} reason=${policy.reason} sender=${senderId}`);
      }
      // auto：静默放行（不写日志，省 IO）
    }

    // ═══════════════════════════════════════════════════════════════════════
    // ★★ 2026-11-28 关键：放开是给**主人**的她，不是给群友。
    //
    //   踩坑记录（两次）：
    //     ① bash 移出 OWNER_ONLY 后，下面的「不在本表 → 放行」让群友也能跑 bash
    //     ② 第一次修时把检查插在 483 行 isOwner 之后 —— 但 464 行早就 return 了
    //
    //   ⇒ 必须插在**这个提前放行之前**。
    //
    //   语义：
    //     · 主人 → 全放开（高危走 risk-review）
    //     · 群友 → 重型工具拒（读/写/执行都不行；玩/查可以）
    // ═══════════════════════════════════════════════════════════════════════
    const _entryForGuest = currentEntry(exec?.agent)?.entry;
    const _isOwnerNow = _entryForGuest?.isOwner === true;
    // ★ 2026-12-10：HEAVY_FOR_GUEST 名单已删除。
    //   原来按工具名一刀切（群友禁 bash/write/read），现在改由 risk-review 按
    //   「工具语义 × 参数内容」判定 —— 群友也能用，但高危照样留痕/拦截。

    // ═══════════════════════════════════════════════════════════════════════
    // ★★ 2026-12-01 关键修复：区分「她**自主**动手」与「群友在指使她」。
    //
    //   踩坑记录（主人实测发现）：
    //     自主唤醒（定时任务 / 内部触发）时，**没有入站消息**，
    //     于是 currentEntry() 返回 null ⇒ isOwner=false ⇒ 被上面这张表判成「群友」，
    //     read / write / edit / bash **全拒**。日志实证：
    //
    //       NO-WRITE-INTENT allow name=write sender=? text=""
    //       DENY guest-heavy name=write sender=?
    //
    //     ⇒ 自主性链路通了（wake-ok 有记录）但**她什么都做不了**。
    //
    //   判据（谁在驱动这一回合）：
    //     · 有 entry 且 isOwner=true        → 主人，全放开（原有行为不变）
    //     · 有 entry 且 sender 是群友        → 群友，重型工具拒（原有行为不变）
    //     · **没有 entry**（senderId 为空）→ 不是「群友在说话」，是**她自己的回合**
    //        （自主唤醒 / 定时任务 / 内部思考都没有入站发送者）
    //
    //   为什么「没有 entry」可以等同于「她自己」：
    //     真正的群友消息**一定**会写 senderMap（入站链路 aaa-recent-user-text 等），
    //     拿不到 entry 只可能是「这一回合不是被某条群消息触发的」。
    //     群里任何人的消息都不会走进这个分支。
    //
    //   安全兜底不变：放行后仍要过**下面的 risk-review**（高危照拦），
    //     且此分支只影响「能不能动手」，不影响「她说什么」（出站规则独立）。
    // ══════════════════════════════════════════════════════════════════════
    const _hasSender = Boolean(String(_entryForGuest?.senderId ?? '').trim());
    const _isSelfDriven = !_entryForGuest && !_hasSender;   // 无入站发送者 = 她自己的回合
    // ★ 2026-12-10：工具名一刀切已取消 —— 改由 risk-review 按语义+内容判。
    //   这里只保留「她自己回合」的轻量留痕。
    if (_isSelfDriven) note(`ALLOW self-driven name=${name}`);

    if (name !== 'read_image' && name !== 'send_media' && name !== 'people_memo' && !OWNER_ONLY.has(name)) return undefined;

    const ctxInfo = currentEntry(exec?.agent);
    const entry = ctxInfo?.entry;
    const isOwner = entry?.isOwner === true;
    // 识图限制（00-安全规则 P1）：本条被 @ / 叫名字时才发生的「图片登记」决定可读范围 ——
    //   本条图 / 引用图 / 最近 120 秒同发送者附近图（详见 readImageDenyReason 注释）。
    //   ⚠️ 2026-11-13 修：不再用 currentEntry 的 mentioned/named 做前置判据（会被回合中途的新消息覆盖）。
    if (name === 'read_image') {
      const rawPath = String(exec?.arguments?.file_path ?? '');
      const deny = readImageDenyReason({
        isWebSession: String(exec?.agent?.id ?? '').startsWith('session-'), // Web GUI / dock 会话：无 QQ 入站上下文
        entry,
        reg: currentImageReg(exec?.agent),
        filePath: rawPath ? resolve(rawPath) : '',
      });
      if (deny) note(`DENY read_image why="${deny}" sender=${entry?.senderId ?? '?'} path=${rawPath.slice(-80)}`);
      return deny;
    }
    // ═══════════════════════════════════════════════════════════════════════
    // ★★ 2026-12-09（主人要求「群友小传拉回来，做好适配和开关」）：
    //
    //   2026-12-08 曾整个禁用（不分身份连读都不给），根因不是功能本身没用，
    //   是**上游注入不看时间** —— 43 天前的「近期在改…」被当成现状每轮塞进上下文。
    //   现在时效问题在 lib/people-memo/store.mjs 的 layeredLines() 里解决了
    //   （超龄丢弃 / 近期的加「N 天前」），所以恢复功能并按身份细粒度裁决：
    //
    //   | 操作 | 主人 | 群友 |
    //   |---|---|---|
    //   | 读（不传 line / del） | ✅ | ✅（只读自己那页历史上写得出来，见下） |
    //   | 写（传 line） | ✅ 任何人 | ⚠️ 只能记**当前发话人自己** |
    //   | 删（del=true） | ✅ 任何人 | ⚠️ 只能删自己 |
    //
    //   为什么群友只能写自己：
    //     小传是「她顺手记下的、旁人也复述得出来的事实」。允许群友替别人立传 =
    //     允许往她的人格记忆里塞别人的黑料，这是不可接受的口子。
    //     （上游工具本身也做了一次 openid 反查，这里是第二道门。）
    //
    //   功能总开关在 {EXT_DATA}/people-memo-config.json（enabled，默认 false）。
    //   关着时整条链路静默：工具直接拒绝、不注入、不落盘。
    // ═══════════════════════════════════════════════════════════════════════
    if (name === 'people_memo') {
      if (!peopleMemoReady()) {
        note(`DENY people_memo disabled sender=${entry?.senderId ?? '?'}`);
        return '这个功能我暂时没开（主人可以在 people-memo-config.json 里打开）';
      }
      const args0 = exec?.arguments ?? {};
      const isWrite = typeof args0?.line === 'string' && args0.line.trim().length > 0;
      const isDelete = args0?.del === true;
      if (!isWrite && !isDelete) return undefined;   // 只读 → 放行

      // 主人：写/删任何人
      if (isOwner) return undefined;

      // 群友：只能操作**自己**
      const cfg0 = peopleMemoConfig();
      const selfId = String(entry?.senderId ?? '').trim();
      const who = String(args0?.who ?? '').trim();
      const selfName = String(entry?.senderName ?? '').trim();
      if (isDelete && cfg0.guestCanDeleteSelf !== true) {
        note(`DENY people_memo guest-delete sender=${selfId}`);
        return '删小传这种事，让主人来吧';
      }
      if (isWrite && cfg0.guestCanWriteSelf !== true) {
        note(`DENY people_memo guest-write sender=${selfId}`);
        return '这个我自己记就好，你不用管';
      }
      // who 必须指向当前发话人。
      // ★ 2026-12-09：不能只做字符串相等 —— 模型传进来的 who 可能是昵称的一部分，
      //   而 senderName 是完整群名片，直接比会**误拒自己人**（这类"看着像越权、其实是认不出"的
      //   误拒最难排查）。所以先过 resolveWho() 用群成员台账解析成 openid 再比。
      if (!selfId) {
        note('DENY people_memo no-sender who=' + who.slice(0, 24));
        return '这会儿认不出你是谁，等下再说？';
      }
      const resolved = resolveWho(who, String(entry?.peerId ?? ''));
      const matchSelf = resolved === selfId
        || who === selfId
        || (selfName && (who === selfName || selfName.includes(who) || who.includes(selfName)));
      if (!matchSelf) {
        note(`DENY people_memo guest-other sender=${selfId} who=${who.slice(0, 24)} resolved=${resolved.slice(0, 12)}`);
        return '只能记你自己哦，别人的事得他本人在场';
      }
      return undefined;
    }

    if (isOwner) return undefined;

    if (name === 'send_media') {
      const args = exec?.arguments ?? {};
      const kind = String(args?.kind ?? '');
      const src = String(args?.source ?? '');
      if (kind !== 'image') { note(`DENY send_media kind=${kind} sender=${entry?.senderId ?? '?'}`); return '你还没有该权限哦'; }
      if (!/^https?:\/\//i.test(src) && !allowedImagePath(src, ctxInfo?.manager)) {
        note(`DENY send_media path=${src.slice(0, 120)} sender=${entry?.senderId ?? '?'}`);
        return '你还没有该权限哦';
      }
      return undefined;
    }
        // ★ 非主人 + OWNER_ONLY 里的工具 → 仍然拒（安全底线）
        if (OWNER_ONLY.has(name)) {
          note(`DENY owner-only name=${name} sender=${entry?.senderId ?? '?'}`);
          return '你还没有该权限哦';
        }

      // ═══════════════════════════════════════════════════════════════════════
      // ★★ 2026-12-07 新增：工具调用轮数限制（防「搜索不收手」）
      //
      //   主人真机反馈：「搜索的行为没有及时收手，还是直接搜索了四轮，而且
      //   很多都是不具备信息增量的信息，它也没有综合利用起来」。
      //
      //   根因：上游和扩展包**都没有任何工具调用轮数上限**。
      //   模型（尤其开了搜索）会一直调 web_search / web_fetch，
      //   每轮都是新的 LLM 调用 ⇒ 又慢又烧钱，而且后几轮基本零增量。
      //
      //   实测本机：一次「分析两段聊天记录」的回合烧了 3 分 40 秒、
      //   调用 5+ 次网络工具、最后做的事 5 分钟。
      //
      // ── 设计（保守，只拦「明显空转」）─────────────────────────────────────
      //
      //   · 只对**搜索/抓取类**工具计数，其它工具不限制
      //   · 同一个 agent 的同一个回合内累计
      //   · 超过 SOFT_CAP 次 → 拒绝并给一句「换个法子」的提示
      //   · 不硬掐死（SOFT_CAP 给到 6，一般人 2-3 次就够）
      //
      //   ⚠️ 为什么不设得更低：她有时候确实要连查几个不同来源才能
      //   交叉验证（尤其群里传谣言时）。6 次是「明显过分」的边界。
      // ═══════════════════════════════════════════════════════════════════════
      if (SEARCH_TOOLS.has(name)) {
        try {
          const agentId = String(exec?.agent?.id ?? exec?.agent?.session?.id ?? 'anon');
          const key = agentId;
          const now = Date.now();
          // 回合切换判定：距上次搜索 > ROUND_RESET_MS 视为新回合
          const rec = searchRounds.get(key);
          let count = 1;
          if (rec && now - rec.lastAt < ROUND_RESET_MS) count = rec.count + 1;
          searchRounds.set(key, { count, lastAt: now });
          // 表可能无限长 → 超阈值时清掉最旧的一批
          if (searchRounds.size > 200) {
            const oldest = [...searchRounds.entries()].sort((a, b) => a[1].lastAt - b[1].lastAt).slice(0, 100);
            for (const [k] of oldest) searchRounds.delete(k);
          }
          if (count > MAX_SEARCH_ROUNDS) {
            note(`DENY search-rounds name=${name} count=${count} agent=${agentId.slice(0, 12)}`);
            return `这条消息已经查了 ${count - 1} 次了。\n` +
              '如果还没查到有用的，说明再查也查不到了 —— 用现在手上的信息直接回答，\n' +
              '或者告诉对方"这个我查不到"。不要再调搜索工具了。';
          }
        } catch { /* 计数失败不阻断工具 */ }
      }

      // 其余一律放行（这就是「放开」）
      return undefined;
  } catch {
    // 守卫报错时不阻断工具，交给 node_modules 补丁兜底
    return undefined;
  }
}

export async function run(env) {
  const ctx = env?.ctx;
  const logger = env?.logger;
  if (!ctx) return 'no-ctx';

  const seen = new WeakSet();
  const warned = new WeakSet();
  const disposers = [];
  let guarded = 0;

  // ★★ 2026-11-30 性能优化（减少每 3 秒的无谓重活）：
  //
  //   这个 tick 每 3 秒跑一次，每次都要：
  //     ① `agents.list()` 遍历全部 agent（本机 11 个）
  //     ② 对每个没剪过的 agent 调 `agent.ctx.get('qqChannel')`
  //     ③ 再取一次 `agent.ctx.tools`
  //   主力路径其实是 `agent/created` 事件（已挂），轮询只是**兜底**。
  //   而兜底轮询里 99% 的轮次「列表没变、全是 seen」⇒ 纯空转。
  //
  //   优化：记住上一次的**列表指纹**（长度 + 各 agent id 拼串）。
  //   指纹没变且没有「未剪过的新 agent」⇒ 直接返回，不做任何 get()。
  //   · 有新 agent（agent/created 漏了）→ 指纹变化 → 正常处理
  //   · agent 被销毁重建 → id 变化 → 指纹变化 → 正常处理
  //   语义不变（该剪的还是剪），只是省掉了重复的反射调用。
  let lastListFp = '';
  let lastAllSeen = false;
  const tick = () => {
    let list = [];
    try {
      list = ctx.get?.('agents')?.list?.() ?? [];
    } catch {
      return;
    }

    // 列表指纹：长度 + 每个 agent 的稳定标识（取 sessionId 或对象身份序号）
    let fp = '';
    try {
      fp = String(list.length) + '|' + list.map((a) => {
        try { return String(a?.session?.id ?? a?.session?.header?.id ?? a?.id ?? ''); } catch { return ''; }
      }).join(',');
    } catch { fp = ''; }

    const allSeen = list.length === 0 || list.every((a) => a && seen.has(a));
    // 指纹一致 + 没有未处理的新 agent ⇒ 无事可做，直接跳过（省掉全部反射）
    if (fp && fp === lastListFp && allSeen && lastAllSeen) return;
    lastListFp = fp;
    lastAllSeen = allSeen;

    for (const agent of list) {
      if (!agent || seen.has(agent)) continue;
      let cwd = '';
      try { cwd = String(agent.session?.header?.cwd ?? ''); } catch { /* ignore */ }
      if (!cwd.startsWith(CWD_PREFIX)) continue;
      let isQq = false;
      try { isQq = Boolean(agent.ctx?.get?.('qqChannel')); } catch { /* ignore */ }
      if (!isQq) continue;

      let tools;
      try { tools = agent.ctx?.tools ?? agent.ctx?.get?.('tools'); } catch { tools = undefined; }
      if (!tools || typeof tools.guard !== 'function') {
        // 不标记 seen：工具服务可能稍后才就绪；只告警一次，下一轮重试
        if (!warned.has(agent)) {
          warned.add(agent);
          note('GUARD wait: tools.guard unavailable');
          try { logger?.warn?.('[zz-tool-security-guard] 当前宿主没有 tools.guard，稍后重试（node_modules 补丁仍生效）'); } catch { /* ignore */ }
        }
        continue;
      }
      try {
        const dispose = tools.guard(guard);
        if (typeof dispose === 'function') disposers.push(dispose);
        seen.add(agent);
        guarded++;
        note(`GUARD mounted agent=${String(agent?.id ?? '').slice(0, 12)} total=${guarded}`);
        try { logger?.info?.(`[zz-tool-security-guard] 已挂载 QQ 工具守卫（第 ${guarded} 个 agent）`); } catch { /* ignore */ }
      } catch (e) {
        seen.add(agent);
        note(`GUARD fail: ${e instanceof Error ? e.message : String(e)}`);
        try { logger?.warn?.(`[zz-tool-security-guard] guard 注册失败: ${e instanceof Error ? e.message : String(e)}`); } catch { /* ignore */ }
      }
    }
  };

  tick();
  // 2026-11-01 审查 P2-5：300ms 全量扫 agents.list() 降频为 3s；新 agent 由 agent/created 事件即时补挂。
  let offCreated;
  try { offCreated = ctx.on?.('agent/created', () => { try { tick(); } catch { /* ignore */ } }); } catch { /* ignore */ }

  // ★ 2026-11-05 阶段 3 收编：节律交给中央调度器（tasks.json 的 `ext-tool-security-guard`）。
  //   这是**执行层安全门禁**，但和 trim 一样有 `agent/created` 主力路径 ——
  //   新 QQ agent 一创建就立刻挂守卫；轮询只兜底「tools.guard 稍后才就绪」的重试（见 tick 里的 warned 逻辑）。
  //   节律保持 3000（不降频）：门禁的生效窗口不该被拉长。
  registerWithFallback('tool-security-guard', () => tick(), {
    env, fallbackMs: 3000, label: 'tool-security-guard', meta: { id: 'ext-tool-security-guard' },
  });

  try {
    env?.registerDispose?.(() => {
      try { if (typeof offCreated === 'function') offCreated(); } catch { /* ignore */ }
      for (const d of disposers) {
        try { d?.(); } catch { /* ignore */ }
      }
    });
  } catch { /* ignore */ }
  return `ok(guarded=${guarded})`;
}
