import isString from 'lodash/isString.js';

/**
 * 东方财富概念板块中常见的非产业主题“噪音”标签（通道、宽基成分、涨跌统计、财务属性等）。
 * 在“热门概念”榜单默认过滤这些伪概念，避免融资融券、深股通、昨日涨停等常年霸榜。
 */
const EXACT_NOISE_CONCEPTS = new Set<string>([
  '融资融券',
  '深股通',
  '沪股通',
  '转债标的',
  '基金重仓',
  '机构重仓',
  '社保重仓',
  'QFII重仓',
  '证金持股',
  'MSCI中国',
  '标准普尔',
  '富时罗素',
  '中证500',
  '深成500',
  '创业板综',
  '创业成份',
  '深证100R',
  '上证180',
  '上证380',
  '上证50',
  '央视50',
  '昨日涨停',
  '昨日连板',
  '昨日触板',
  '昨日首板',
  '百元股',
  '破净股',
  '高价股',
  '低价股',
  '微盘股',
  '高股息',
  '高送转',
  '预盈预增',
  '预亏预减',
  '送转预期',
  '股权转让',
  '股权激励',
  '举牌概念',
  '增持回购',
  '回购增持再贷款概念',
  'ST股',
  'AB股',
  'AH股',
  'B股',
  '次新股',
  '注册制次新股',
  '新股与次新股',
  '参股新三板',
  '中字头',
  '央国企改革',
  '国企改革',
  '地方国企改革',
  '深圳特区',
  '上海板块',
  '北京板块',
  '广东板块',
  '浙江板块',
  '江苏板块',
  '山东板块',
  '四川板块',
  '福建板块',
  '湖北板块',
  '湖南板块',
  '安徽板块',
  '河南板块',
  '河北板块',
  '辽宁板块',
  '陕西板块',
  '重庆板块',
  '天津板块',
  '江西板块',
  '云南板块',
  '广西板块',
  '山西板块',
  '新疆板块',
  '吉林板块',
  '黑龙江',
  '贵州板块',
  '海南板块',
  '甘肃板块',
  '内蒙古',
  '宁夏板块',
  '青海板块',
  '西藏板块',
  '汇金概念',
  '参股银行',
  '参股保险',
  '参股期货',
  '债转股',
  '壳资源',
  '定增破发',
  '北交所概念',
  '专精特新',
  '独角兽',
  '茅指数',
  '宁组合',
  '内贸概念',
  '出海概念',
  '人民币贬值受益',
  '核准制次新股',
  '分拆预期',
  '退市警示'
]);

const NOISE_CONCEPT_PATTERNS: RegExp[] = [
  /_$/,
  /^HS300/i,
  /^MSCI/i,
  /^昨日/,
  /^今日/,
  /重仓$/,
  /板块$/,
  /次新股$/,
  /成份$/,
  /^上证\d+/,
  /^深证\d+/,
  /^中证\d+/,
  /^创业板\d+/,
  /^标普/,
  /^富时/,
  /^ST/i,
  /含一字/,
  /含可转债/,
  /连板/,
  /触板/,
  /涨停/,
  /跌停/
];

/**
 * 清理东方财富行业/概念名称尾部的罗马数字后缀（如 Ⅱ/Ⅲ）与下划线
 */
export function normalizeSectorName(rawName: unknown): string {
  if (!isString(rawName)) return '';
  return rawName
    .trim()
    .replace(/_+$/g, '')
    .replace(/[ⅠⅡⅢⅣ]+$/g, '')
    .trim();
}

/**
 * 判断概念板块是否属于非产业主线的噪音标签
 */
export function isNoiseConceptName(rawName: unknown): boolean {
  if (!isString(rawName)) return true;
  const trimmed = rawName.trim();
  if (!trimmed) return true;
  const cleaned = normalizeSectorName(trimmed);
  if (EXACT_NOISE_CONCEPTS.has(trimmed) || EXACT_NOISE_CONCEPTS.has(cleaned)) {
    return true;
  }
  return NOISE_CONCEPT_PATTERNS.some((pattern) => pattern.test(trimmed));
}
