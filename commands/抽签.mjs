/** 抽签：抽一签看吉凶（botplay 卡片，可再来一签）。 */
import { defineCommand } from '../lib/core/command.mjs';
import { triggerCard } from '../lib/card-bridge.mjs';

export default defineCommand({
  name: ['抽签', '运势'],
  usage: '/抽签',
  description: '抽一签看今天的吉凶（可再来一签）',
  async run(ctx) {
    return triggerCard(ctx, 'fortune');
  },
});;
