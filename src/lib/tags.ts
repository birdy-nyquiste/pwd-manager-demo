// Tag taxonomy. Each dimension answers exactly one question, and every value
// inside a dimension sits at the same level of granularity.

export type Lang = "en" | "zh";
export type Label = { en: string; zh: string };

export type TagValue = { id: string; label: Label; hint?: Label };

export type Dimension = {
  id: DimensionId;
  label: Label;
  question: Label;
  select: "one" | "many";
  /** Whether AI (or the local lookup table) may suggest values. */
  suggestable: boolean;
  values: TagValue[];
};

export type DimensionId =
  | "service"
  | "risk"
  | "money"
  | "space"
  | "lifecycle"
  | "signin"
  | "region";

const v = (id: string, en: string, zh: string, hintEn?: string, hintZh?: string): TagValue => ({
  id,
  label: { en, zh },
  hint: hintEn ? { en: hintEn, zh: hintZh ?? hintEn } : undefined,
});

export const DIMENSIONS: Dimension[] = [
  {
    id: "service",
    label: { en: "Service type", zh: "服务类型" },
    question: { en: "What is it?", zh: "这是什么服务？" },
    select: "one",
    suggestable: true,
    values: [
      v("banking", "Banking", "银行"),
      v("payments", "Payments & wallets", "支付与钱包"),
      v("investing", "Investing & crypto", "投资与加密货币"),
      v("insurance", "Insurance", "保险"),
      v("email_identity", "Email & identity", "邮箱与身份", "Gmail, Apple ID, Microsoft account", "Gmail、Apple ID、微软账户"),
      v("social", "Social & messaging", "社交与通讯"),
      v("telecom_utilities", "Telecom & utilities", "通信与公共事业"),
      v("government", "Government & public", "政务与公共服务"),
      v("shopping", "Shopping", "购物"),
      v("food_drink", "Food & drink", "餐饮", "Delivery, restaurants, coffee, tea", "外卖、餐厅、咖啡、茶饮"),
      v("travel", "Travel & transport", "出行与旅游"),
      v("entertainment", "Entertainment & streaming", "娱乐与流媒体"),
      v("health", "Health & fitness", "健康与运动"),
      v("gaming", "Gaming", "游戏"),
      v("work", "Work & productivity", "工作与效率"),
      v("developer", "Developer & cloud", "开发与云服务"),
      v("education", "Education", "教育学习"),
    ],
  },
  {
    id: "risk",
    label: { en: "Risk tier", zh: "风险等级" },
    question: { en: "What if someone breaks in?", zh: "被盗后果有多严重？" },
    select: "one",
    suggestable: true,
    values: [
      v("root", "Root", "根账户", "Can reset other accounts", "可以重置其他账户"),
      v("high", "High", "高", "Money or legal identity", "涉及资金或法定身份"),
      v("medium", "Medium", "中", "Personal data or reputation", "个人数据或声誉"),
      v("low", "Low", "低", "Little to lose", "损失很小"),
    ],
  },
  {
    id: "money",
    label: { en: "Money exposure", zh: "资金关联" },
    question: { en: "How can it cost me money?", zh: "它会怎样让我花钱或损失钱？" },
    select: "many",
    suggestable: true,
    values: [
      v("balance", "Holds balance/assets", "存有余额/资产"),
      v("card_on_file", "Card on file", "绑定了银行卡"),
      v("recurring", "Recurring charge", "自动续费"),
      v("none", "None", "无"),
    ],
  },
  {
    id: "space",
    label: { en: "Space", zh: "归属" },
    question: { en: "Whose account is it?", zh: "这是谁的账户？" },
    select: "one",
    suggestable: false,
    values: [
      v("personal", "Personal", "个人"),
      v("family", "Family-shared", "家庭共享"),
      v("work", "Work", "工作"),
      v("side_business", "Side business", "副业"),
    ],
  },
  {
    id: "lifecycle",
    label: { en: "Lifecycle", zh: "使用状态" },
    question: { en: "How alive is it?", zh: "还在用吗？" },
    select: "one",
    suggestable: false,
    values: [
      v("active", "Active", "常用", "Weekly or more", "每周都用"),
      v("occasional", "Occasional", "偶尔用"),
      v("dormant", "Dormant", "闲置", "No use in 6+ months", "超过 6 个月未用"),
      v("to_close", "To close", "待注销"),
    ],
  },
  {
    id: "signin",
    label: { en: "Sign-in protection", zh: "登录保护" },
    question: { en: "How is it locked?", zh: "用什么方式保护登录？" },
    select: "one",
    suggestable: false,
    values: [
      v("password_only", "Password only", "仅密码"),
      v("sms", "SMS code", "短信验证码"),
      v("authenticator", "Authenticator / security key", "验证器 / 安全密钥"),
      v("passkey", "Passkey", "通行密钥"),
      v("sso", "Sign in with Google/Apple/WeChat", "第三方登录（Google/Apple/微信）"),
    ],
  },
  {
    id: "region",
    label: { en: "Region", zh: "地区" },
    question: { en: "Domestic or international?", zh: "国内还是国外服务？" },
    select: "one",
    suggestable: true,
    values: [
      v("domestic", "Domestic", "国内"),
      v("international", "International", "国外"),
    ],
  },
];

export const DIMENSION_BY_ID = Object.fromEntries(DIMENSIONS.map((d) => [d.id, d])) as Record<
  DimensionId,
  Dimension
>;

export const SUGGESTABLE_DIMENSIONS = DIMENSIONS.filter((d) => d.suggestable).map((d) => d.id);

export function valueIds(dim: DimensionId): string[] {
  return DIMENSION_BY_ID[dim].values.map((x) => x.id);
}

export function valueLabel(dim: DimensionId, id: string, lang: Lang): string {
  return DIMENSION_BY_ID[dim]?.values.find((x) => x.id === id)?.label[lang] ?? id;
}

/** A single applied tag. `source` records who set it. */
export type TagSource = "user" | "ai" | "rule";
export type AppliedTag = { dim: DimensionId; value: string; source: TagSource };

/** Suggested values per suggestable dimension. */
export type Suggestion = Partial<Record<DimensionId, string[]>>;
