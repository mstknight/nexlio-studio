export interface ModelOption {
  id: string
  name: string
  value: string
  label: string
  descZh: string
  descEn: string
  tagZh?: string
  tagEn?: string
}

export const AVAILABLE_MODELS: ModelOption[] = [
  {
    id: 'auto',
    name: 'auto',
    value: 'auto',
    label: '自动优选 (Auto)',
    descZh: '自动优选 (根据任务自适应路由)',
    descEn: 'Auto (Task-adaptive routing)',
    tagZh: '智能',
    tagEn: 'Smart',
  },
  {
    id: 'gemini-3.8-flash',
    name: 'gemini-3.8-flash',
    value: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    descZh: '极速响应与日常编程推理',
    descEn: 'Ultra-fast daily coding & reasoning',
    tagZh: '推荐',
    tagEn: 'Default',
  },
  {
    id: 'gemini-3.1-pro-preview',
    name: 'gemini-3.1-pro-preview',
    value: 'gemini-3.1-pro-preview',
    label: 'Gemini 3.1 Pro',
    descZh: '深度思考与复杂架构设计',
    descEn: 'Deep reasoning & complex architectures',
    tagZh: '强劲',
    tagEn: 'Pro',
  },
  {
    id: 'gemini-2.5-pro',
    name: 'gemini-2.5-pro',
    value: 'gemini-2.5-pro',
    label: 'Gemini 2.5 Pro',
    descZh: '成熟稳定的长上下文模型',
    descEn: 'Stable & long context window',
  },
  {
    id: 'gemini-3.1-flash-lite',
    name: 'gemini-3.1-flash-lite',
    value: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash-Lite',
    descZh: '超轻量极低延迟模型',
    descEn: 'Ultra-lightweight low latency',
    tagZh: '极速',
    tagEn: 'Lite',
  },
]

export const DEFAULT_MODEL = 'gemini-3.8-flash'
