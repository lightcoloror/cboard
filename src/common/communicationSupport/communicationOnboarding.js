const ONBOARDING_STEPS = [
  {
    id: 'express',
    title: '患者表达',
    description: '点图片组成表达，选择一句话后朗读或收藏。'
  },
  {
    id: 'receive',
    title: '接收理解',
    description: '照护者说话或输入文字，核对图片后放大给对方看。'
  },
  {
    id: 'offline',
    title: '离线优先',
    description: '图板、按词配图、图片和历史都在本机，联网后可使用智能润色。'
  }
];

export const COMMUNICATION_ONBOARDING_CONTENT = Object.freeze({
  eyebrow: '双向沟通 · 第一次使用',
  title: '图片帮助双方理解',
  steps: Object.freeze(ONBOARDING_STEPS.map(step => Object.freeze({ ...step })))
});
