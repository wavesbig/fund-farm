import fs from 'node:fs';
import path from 'node:path';
import { isArray, isObject, isString } from 'lodash';
import { normalizeSectorName } from './noiseFilter';
import type { HotSectorItem, SectorRelatedFundItem } from './types';

interface RawFundItem {
  code: string;
  name: string;
}

interface StaticFundCatalog {
  allFunds: RawFundItem[];
  nameByCode: Map<string, string>;
  targetsByCode: Record<string, string>;
}

let cachedCatalog: StaticFundCatalog | null = null;

function loadStaticFundCatalog(): StaticFundCatalog {
  if (cachedCatalog) return cachedCatalog;

  const publicDir = path.join(process.cwd(), 'public');
  let allFunds: RawFundItem[] = [];
  let targetsByCode: Record<string, string> = {};

  try {
    const rawFunds = fs.readFileSync(path.join(publicDir, 'allFund.json'), 'utf8');
    const parsed = JSON.parse(rawFunds);
    if (isArray(parsed)) {
      allFunds = parsed
        .filter((item: any) => isString(item?.code) && isString(item?.name))
        .map((item: any) => ({ code: item.code.trim(), name: item.name.trim() }));
    }
  } catch (err) {
    console.warn('[sectorFundMatcher] Failed to read public/allFund.json:', err);
  }

  try {
    const rawSectors = fs.readFileSync(path.join(publicDir, 'fundSectors.json'), 'utf8');
    const parsed = JSON.parse(rawSectors);
    if (isObject(parsed) && isObject((parsed as any).targets)) {
      targetsByCode = (parsed as any).targets as Record<string, string>;
    }
  } catch (err) {
    console.warn('[sectorFundMatcher] Failed to read public/fundSectors.json:', err);
  }

  const nameByCode = new Map<string, string>();
  for (const item of allFunds) {
    nameByCode.set(item.code, item.name);
  }

  cachedCatalog = { allFunds, nameByCode, targetsByCode };
  return cachedCatalog;
}

/**
 * 东方财富板块名 -> 基金/指数高频关键词扩展表
 * 让如“计算机 / 软件开发 / 工业金属 / 电子”等板块能精准命中对应主题 ETF 和指数基金
 */
const SECTOR_KEYWORD_SYNONYMS: Array<{ triggers: string[]; keywords: string[] }> = [
  {
    triggers: ['计算机', '软件', 'IT服务', '信创', '操作系统', '办公软件', '网安', '网络安全', '数据安全'],
    keywords: ['计算机', '软件', '信创', '云计算', '大数据', '人工智能', '数字经济', '信息技术']
  },
  {
    triggers: ['人工智能', 'AI', '算力', 'AIGC', '大模型', 'MLOps', '东数西算', '液冷'],
    keywords: ['人工智能', '云计算', '大数据', '算力', '机器人', '科技', '科创']
  },
  {
    triggers: ['半导体', '芯片', '集成电路', '光刻', '存储芯片', '封装'],
    keywords: ['半导体', '芯片', '集成电路', '电子', '科创']
  },
  {
    triggers: ['电子', '消费电子', '光学光电', '元件', 'PCB', '面板', '苹果'],
    keywords: ['电子', '消费电子', '半导体', '芯片', '科技']
  },
  {
    triggers: ['通信', '5G', '光模块', 'CPO', '卫星', '商业航天'],
    keywords: ['通信', '5G', '卫星', '信息技术', '科技']
  },
  {
    triggers: ['有色', '工业金属', '贵金属', '黄金', '铜', '铝', '小金属', '稀土', '能源金属'],
    keywords: ['有色', '黄金', '稀土', '矿业', '资源', '大宗商品']
  },
  {
    triggers: ['电力设备', '电网', '电池', '光伏', '风电', '储能', '锂电', '新能源'],
    keywords: ['新能源', '电池', '光伏', '电网', '电力', '碳中和', '低碳']
  },
  {
    triggers: ['公用事业', '电力', '水电', '核电', '绿电', '燃气'],
    keywords: ['电力', '公用事业', '绿色电力', '红利', '能源']
  },
  {
    triggers: ['医药', '生物', '创新药', '医疗', '中药', '化学制药', '医疗器械', '疫苗'],
    keywords: ['医药', '医疗', '创新药', '生物科技', '中药', '医疗器械']
  },
  {
    triggers: ['国防军工', '军工', '航天', '航空', '船舶', '低空', '通用航空', '大飞机'],
    keywords: ['军工', '国防', '航天', '航空', '高端装备']
  },
  {
    triggers: ['机械', '机器人', '人形机器人', '工程机械', '机床', '自动化', '工业母机'],
    keywords: ['机器人', '机械', '机床', '装备', '智能制造']
  },
  {
    triggers: ['汽车', '智能汽车', '无人驾驶', '新能源车', '汽配', '零部件'],
    keywords: ['汽车', '新能源汽车', '智能汽车', '汽车零部件', '电池']
  },
  {
    triggers: ['非银金融', '证券', '券商', '保险', '金融科技', '多元金融'],
    keywords: ['证券', '金融科技', '非银行金融', '金融', '券商']
  },
  { triggers: ['银行', '国有大行', '股份制银行', '城商行'], keywords: ['银行', '红利', '金融'] },
  {
    triggers: ['食品饮料', '白酒', '酿酒', '饮料', '乳品', '食品', '消费'],
    keywords: ['白酒', '酒', '食品饮料', '主要消费', '消费']
  },
  { triggers: ['家用电器', '家电', '白色家电', '黑色家电', '小家电'], keywords: ['家电', '家用电器', '消费'] },
  {
    triggers: ['传媒', '游戏', '影视', '视频媒体', '广告', '出版', '短剧', '数字媒体'],
    keywords: ['传媒', '游戏', '动漫', '影视', '互联网']
  },
  { triggers: ['石油', '石化', '油气', '油服'], keywords: ['石油', '油气', '能源', '石化'] },
  { triggers: ['煤炭', '煤化工'], keywords: ['煤炭', '能源', '资源', '红利'] },
  { triggers: ['化工', '化学', '新材料', '化纤', '化肥', '农化'], keywords: ['化工', '新材料', '材料'] },
  { triggers: ['钢铁', '特钢'], keywords: ['钢铁', '资源', '材料'] },
  { triggers: ['房地产', '地产', '物业'], keywords: ['地产', '房地产', '金融地产'] },
  { triggers: ['建筑', '基建', '建材', '水泥', '工程'], keywords: ['基建', '建筑材料', '一带一路', '央企'] },
  {
    triggers: ['农林牧渔', '养殖', '畜牧', '农业', '粮食', '种业', '猪肉'],
    keywords: ['畜牧', '养殖', '农业', '农牧', '粮食']
  },
  {
    triggers: ['交通运输', '航运', '港口', '铁路', '物流', '机场', '航空运输'],
    keywords: ['运输', '交通', '高铁', '红利']
  },
  { triggers: ['环保', '碳中和', '水务', '固废'], keywords: ['环保', '碳中和', '环境治理'] },
  { triggers: ['旅游', '酒店', '免税', '商贸零售', '美容护理', '纺织服饰'], keywords: ['旅游', '消费', '可选消费'] }
];

const EXCLUDED_FUND_NAME_PATTERN = /(债|货币|现金|短融|同业存单|理财|养老|FOF|定期开放|定开|持有期)/i;

/**
 * 为指定板块提取匹配关键词列表
 */
export function extractSectorKeywords(rawSectorName: string): string[] {
  const cleaned = normalizeSectorName(rawSectorName);
  if (!cleaned) return [];

  const keywords = new Set<string>([cleaned]);

  // 若名称较长（>=4字），补充去掉“概念/产业/主题/服务/设备/设备及服务”等泛词后的核心词干
  const stem = cleaned.replace(/(概念|主题|产业|行业|设备|材料|制品|服务|综合|开发|应用|系统)$/g, '').trim();
  if (stem.length >= 2) {
    keywords.add(stem);
  }

  for (const entry of SECTOR_KEYWORD_SYNONYMS) {
    const matched = entry.triggers.some(
      (trigger) => cleaned.includes(trigger) || (stem.length >= 2 && trigger.includes(stem))
    );
    if (matched) {
      for (const kw of entry.keywords) {
        keywords.add(kw);
      }
    }
  }

  return Array.from(keywords).filter((k) => k.length >= 2);
}

function getSeriesKey(fundName: string): string {
  return fundName
    .replace(/\([^)]*\)/g, '')
    .replace(/（[^）]*）/g, '')
    .replace(/[A-Z]$/i, '')
    .trim();
}

/**
 * 按板块名称检索最相关的指数基金 / ETF / 主题基金
 */
export function findRelatedFundsForSector(
  sectorName: string,
  limit = 20
): { keywords: string[]; funds: SectorRelatedFundItem[] } {
  const keywords = extractSectorKeywords(sectorName);
  if (keywords.length === 0) {
    return { keywords: [], funds: [] };
  }

  const catalog = loadStaticFundCatalog();
  const exactClean = normalizeSectorName(sectorName);
  const candidates: SectorRelatedFundItem[] = [];
  const seenCodes = new Set<string>();

  // 第一梯队：从 fundSectors.json 基准指数映射中匹配（纯度最高）
  for (const [code, trackingIndex] of Object.entries(catalog.targetsByCode)) {
    if (!isString(trackingIndex) || !trackingIndex) continue;
    const fundName = catalog.nameByCode.get(code) || '';
    if (!fundName || EXCLUDED_FUND_NAME_PATTERN.test(fundName)) continue;

    let score = 0;
    if (trackingIndex.includes(exactClean)) {
      score += 65;
    } else {
      for (let i = 0; i < keywords.length; i++) {
        if (trackingIndex.includes(keywords[i])) {
          score += i === 0 ? 55 : i <= 2 ? 42 : 30;
          break;
        }
      }
    }

    if (score <= 0) continue;

    const hasEtfWord = /ETF/i.test(fundName);
    const isLianjie = fundName.includes('联接');
    const isPureEtf = hasEtfWord && !isLianjie;
    const isClassC = /C$|C\)|C）/.test(fundName);
    if (isPureEtf) score += 14;
    else if (isLianjie) score += 13;
    if (fundName.includes(exactClean)) score += 10;
    if (isClassC) score -= 4;

    candidates.push({
      code,
      name: fundName,
      trackingIndex,
      matchType: 'index',
      isEtf: isPureEtf,
      fundChannel: isPureEtf ? 'etf' : 'otc',
      score
    });
    seenCodes.add(code);
  }

  // 第二梯队：若基准指数匹配不足，从 allFund.json 名称补充主题基金
  if (candidates.length < limit * 2) {
    const primaryKeywords = keywords.slice(0, 4);
    for (const fund of catalog.allFunds) {
      if (seenCodes.has(fund.code)) continue;
      if (EXCLUDED_FUND_NAME_PATTERN.test(fund.name)) continue;

      let score = 0;
      if (fund.name.includes(exactClean)) {
        score += 48;
      } else {
        for (let i = 0; i < primaryKeywords.length; i++) {
          if (fund.name.includes(primaryKeywords[i])) {
            score += i === 0 ? 38 : 26;
            break;
          }
        }
      }

      if (score <= 0) continue;
      const hasEtfWord = /ETF/i.test(fund.name);
      const isLianjie = fund.name.includes('联接');
      const isPureEtf = hasEtfWord && !isLianjie;
      const isIndex = fund.name.includes('指数') || hasEtfWord;
      if (isPureEtf) score += 10;
      else if (isLianjie || isIndex) score += 9;
      if (/C$|C\)|C）/.test(fund.name)) score -= 4;

      candidates.push({
        code: fund.code,
        name: fund.name,
        trackingIndex: catalog.targetsByCode[fund.code] || null,
        matchType: 'name',
        isEtf: isPureEtf,
        fundChannel: isPureEtf ? 'etf' : 'otc',
        score
      });
      seenCodes.add(fund.code);
    }
  }

  candidates.sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));

  // 同系列基金去重，并均衡召回场外基金（联接/指数/主题）与场内 ETF，避免只返回场内 ETF
  const otcBucket: SectorRelatedFundItem[] = [];
  const etfBucket: SectorRelatedFundItem[] = [];
  const seenSeries = new Set<string>();
  const halfCap = Math.ceil(limit / 2);

  for (const item of candidates) {
    const seriesKey = `${item.fundChannel}:${getSeriesKey(item.name)}`;
    if (seenSeries.has(seriesKey)) continue;
    seenSeries.add(seriesKey);
    if (item.fundChannel === 'etf') {
      if (etfBucket.length < limit) etfBucket.push(item);
    } else {
      if (otcBucket.length < limit) otcBucket.push(item);
    }
    if (otcBucket.length >= halfCap && etfBucket.length >= halfCap) {
      // 两侧都凑够一半后可继续补充少量，最多扫描到两倍上限
      if (otcBucket.length + etfBucket.length >= limit * 2) break;
    }
  }

  const takeOtc = Math.min(otcBucket.length, Math.max(halfCap, limit - Math.min(etfBucket.length, halfCap)));
  const takeEtf = Math.min(etfBucket.length, limit - takeOtc);
  const combined = [...otcBucket.slice(0, takeOtc), ...etfBucket.slice(0, takeEtf)].sort(
    (a, b) => b.score - a.score || a.code.localeCompare(b.code)
  );

  return { keywords, funds: combined.slice(0, limit) };
}

/**
 * 计算用户持仓/自选基金与热点板块的共振映射
 * 返回：{ [sectorCode]: 命中的基金代码列表 }
 */
export function computeHoldingSectorResonance(
  fundCodes: string[],
  sectors: Pick<HotSectorItem, 'code' | 'name'>[]
): Record<string, string[]> {
  if (!isArray(fundCodes) || fundCodes.length === 0 || !isArray(sectors) || sectors.length === 0) {
    return {};
  }

  const catalog = loadStaticFundCatalog();
  const normalizedFunds = fundCodes
    .map((code) => {
      const c = isString(code) ? code.trim() : '';
      if (!c) return null;
      const target = catalog.targetsByCode[c] || '';
      const name = catalog.nameByCode.get(c) || '';
      return { code: c, searchText: `${target} ${name}` };
    })
    .filter((x): x is { code: string; searchText: string } => Boolean(x && x.searchText.trim()));

  if (normalizedFunds.length === 0) return {};

  const result: Record<string, string[]> = {};
  for (const sector of sectors) {
    const keywords = extractSectorKeywords(sector.name).slice(0, 5);
    if (keywords.length === 0) continue;

    const matchedCodes: string[] = [];
    for (const f of normalizedFunds) {
      if (keywords.some((kw) => f.searchText.includes(kw))) {
        matchedCodes.push(f.code);
      }
    }
    if (matchedCodes.length > 0) {
      result[sector.code] = matchedCodes;
    }
  }

  return result;
}
