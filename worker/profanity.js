/*
 * 작품 리뷰(worker/reviewApi.js)의 비속어 검사. seunglim_plugin 의 구매자 평가에서 옮겨 왔다
 * (src/content/profanity.ts 의 단어 목록 + src/lib/profanity.ts 의 검사).
 *
 * 숫자·기호·띄어쓰기·낱자모를 섞거나 늘여 쓴 것도 찾으므로 단어는 평소 쓰는 모양으로 한 번만 적는다.
 * `[시씨]발` 은 시발과 씨발이다. 목록을 고치면 `npm test` 를 돌린다(평범한 문장도 함께 시험한다).
 *
 * 줄거리를 말할 때 나오는 말(자살해서, 죽여버린, 목매달아, 성폭행 같은 것)과
 * 장르를 가리키는 말(야설, 씹덕)은 원래 목록에서 뺐다.
 * 문학 리뷰에서는 욕이 아니라 내용 설명이기 때문이다. 빠져나간 글은 관리 페이지에서 숨긴다.
 */

const korean = {
  anywhere: `
    [시씨쉬쒸씌싀쌰]발 [시씨쒸쉬씌]발[놈년럼련] [씨쒸씌]팔 씨벌 [시씨쓰][부브][랄럴] 씨부[렁리] [씹쉽]할 씹팔 쉽알
    [새쌔섀쉐쎄색샛]끼 [새섀쌔쉐]꺄 새퀴 개[객]끼 개객기 개샊 개새
    [병븅뷩뼝뷍벵]신 [병븅][쉰싄] 병딱 [지쥐즤]랄 옘병 얌병 엠병
    좆 좇[까같나밥도되] 좃[까같나밥도되] 좁밥 개존[나내]
    씹[새쌔세쉐섹년놈창치탱질물빨상] 씹선비 씹구멍 씹게이 개씹
    썅 쌍[년놈] 쌍판[대때]기 잡[년놈] 미친[놈년넘] 또라이 똘아이 찐따
    호로자식 호래자식 후레자식 후래자식 개호로 개후레
    니애[미비] 니에[미비] 네애[미비] 네에미 니미럴 니기미 느금마 느그애[미비] 느개비 엠창 앰창 엄창 엠생 앰생 애미뒤 엠뒤 앰뒤
    화냥년 양갈보 매춘부 창녀 걸레년 개걸레
    빡대가리 돌대가리 닭대가리 새대가리 개대가리 대갈통 대갈빡 대굴빡 머갈통 아갈머리 주둥아리 싸물어
    나가뒤[져지질] 나가죽어 자살해라 자살하세요 자살하렴 뒈[져지질] 뒤질래 디질래
    엿먹[어으] 엿같 엿이나 꼴값 꼴통 정신병자 저능아
    짱[깨꼴] 짱골라 쪽[바빠]리 쪽발이 [깜껌]둥이 니그로 조센징 똥남아 똥꼬충 한남충 맘충 급식충 일베충 틀딱 김치녀 된장녀 보슬아치 꼴페미 페미년 [전절]라디언 개쌍도 빠가야로
    섹[스쓰] 쎅[스쓰] 쌕스 섹파 폰섹 포르노 뽀르노 야애니 빠구리 떡치기 펠라치오 육변기 좆집
    젖[탱통] 젖꼭지 젖가슴 봊 개보지 보지[년털물빨] 보지구멍 보짓물 개자지 자지[털빨] 똥구멍 똥꾸멍 똥꼬 질싸 입싸
    몸캠 조건만남 원조교제 룸싸롱 안마방 오피걸 키스방 출장안마 출장마사지
    [빠뻐][큐뀨] [뻑퍽빡]큐 [뻑퍽]유 마더퍼커 머더퍼커 [썬선]오브비치
    ㅅㅂ ㅆㅂ ㅆㅍ ㅂㅅ ㅄ ㅈㄹ ㅈㄴ ㅈㄲ ㄱㅅㄲ ㅅㄲ ㄲㅈ ㄷㅊ ㅁㅊㄴ ㄴㄱㅁ ㅆㄴ ㅗㅗ ㅉㄲ
    ㅆ[발팔벌바년놈] ㅅ[발팔벌끼] ㅈ[같까밥나망되돼랄] ㅂ신 병ㅅ 새ㄲ 미친ㄴ 개ㅅㄲ
  `,
  atStart: `
    [시쉬슈쓰]팔 [시쉬쒸슈스쓰]벌 [시씨쉬쒸]펄 [시씨쉬슈]빨 [슈스쓰]발 [씨쓰쒸씌싀]바 [시씨]불 [시씨][댕뎅] 십새
    개[세쌔]끼 개새키 개시끼 개쉑 개쉐[리이] 개색[히희] 개샛기 개섹 개같 개같은 개같네 개가튼 개소리 개자식 개놈 개잡것 개돼지 개백정 개쓰레기 개좃
    빙신 벙신 등신 지럴 염병 존나 존내 조낸 졸라[싫못구별] 조까[라치] 족[같까] 조[같가]튼 조같 좃
    니어미 니엄마 느금 애[미비]뒤 애미 갈보 창[년놈] 아가리 육갑 검둥이
    [쳐처]먹[어었는고네] [쳐처]맞[아을고네]
    보빨 니[보자]지 잠지 불알 부랄 꼴[리려린렸] 따먹[고어었는] 대딸 딸딸이 딸[치쳐쳤잡] 자위 후장 발정난 떡쳤
    [뻐퍼]킹 시ㅂ 씨ㅂ 지ㄹ 존ㄴ
  `,
  alone: `
    시바 쉬바 스바 씨부 니미 늬미 졸라 조까 돌아이 닥쳐 닥쳐라 아닥 꺼져라 뒤져라 디져라 미친개 개시키
    메갈 일베 정박아 지잡대 야동 애널 딜도 려차
  `,
};

/** Words above that mean something else when their syllables stand apart, as in 개 소리 or 신 기능. */
const koreanNeverSplit = `
  개소리 개같 개섹 개시키 개새 개쓰레기 등신 시불 시바 자위 후장 불알 부랄 아닥 야동 보빨 돌아이 정박아 아가리 딜도 새대가리 개대가리 미친개 잡[년놈] 쌍[년놈] 려차 새퀴
`;

/** Ordinary words that hold one of the above. These are regular expressions. */
const koreanAllowed = [
  "시발(?:점|역|택시|자동차|지점|지에서)", "[다동도즉혹수임표전출일당역잠게제지드몇택개단]시발", "\\d\\s*시\\s*발",
  "(?:[날글솜맵말불]|저|가)씨[발팔벌바]", "시빨[간갛개]", "[슈스]발(?:리에|블랑|바르)", "씨바스", "시불[가능]",
  "[질발염성]병\\s*신[고규약]", "새끼(?:손|발|줄|고양이|강아지|돼지|치기)", "새퀴즈", "개새로", "개새[ ]?(?:제품|버전|기능)", "또라이[브트]",
  "(?:한|두|세|네|몇|여러|\\d)\\s*개\\s*같", "등신[대불]", "갈보리", "보빨리", "불알(?:친구|려)", "자위[대권적]",
  "섹스(?:텟|테트|투플렛|폰)", "(?:에|서|유니|미들)섹스", "애미톤", "닥쳐[온올왔]",
];

/** Swearing hidden behind a mask, such as 씨X and f**k. Each has the letter it begins with, and a regular expression. */
const masked = [
  ["개", "(?<![가-힣])개[x*]{2}(?![a-z])"], ["개", "개새[x*]"], ["씨", "(?<![가-힣])씨[x*]{1,2}(?![a-z])"], ["시", "(?<![가-힣])시x{1,2}(?![a-z])"],
  ["f", "(?<![a-z])f[*#@]{2,3}(?:k|(?![a-z*]))"], ["s", "(?<![a-z])s[*#@]{2}t(?![a-z])"], ["b", "(?<![a-z])b[*#@]{3}h(?![a-z])"],
  ["c", "(?<![a-z])c[*#@]{2}t(?![a-z])"], ["n", "(?<![a-z])n[*#@]{3,4}[ra](?![a-z])"],
];

/** Any language written in Latin letters, without accents. */
const latin = {
  anywhere: `
    fuck fcuk phuck motherfck cunt asshole arsehole asswipe asshat dumbass jackass fatass bitch biatch bullshit horseshit dipshit batshit
    dickhead cocksuck blowjob handjob rimjob cumshot creampie gangbang bukkake deepthroat masturbat dildo jizz porn hentai titties whore slut
    faggot retarded wetback raghead towelhead
    tlqkf tlqkd tlvkf qudtls wlfkf whssk rotorl alclssh alclssus
    ssibal ssival ssipal ssibbal shibal gaesaek gaeseki gaesekki byungsin byeongsin byungshin
    vaffanculo hurensohn arschloch gilipollas putangina
  `,
  atStart: "shit nigger nigga twat sibal jiral scheiss scheisse",
  alone: `
    ass asses arse dick cock prick pussy pussies cum cumming tits boob boobies bastard fag wank wanker wanking douche douchebag skank hooker milf
    rape raped rapist anal anus penis vagina sex horny orgy bollocks mofo pedo
    negro chink gook kike spic coon paki tranny jap
    kys stfu gtfo fck fcking fckin fking fkn fuk fuking fukin fukk fuc fuq
    puta puto mierda pendejo pendeja cabron joder chinga chingar verga culero maricon caralho porra buceta viado foda
    merde putain connard connasse salope encule nique fotze wichser schlampe cazzo stronzo puttana minchia
    kurwa blyat cyka pizda orospu siktir amk bangsat kontol memek
  `,
};

const latinAllowed = ["scunthorpe", "shii?take", "sniggers?", "kick[ -]?ass"];

/** Other scripts, found anywhere. */
const others = `
  操你 草泥马 草泥馬 傻逼 傻屄 煞笔 他妈的 他媽的 妈的 媽的 你妈逼 王八蛋 婊子 肏 贱人 賤人 狗日的 去死 脑残 腦殘 幹你 機掰 雞掰
  死ね くそったれ クソ野郎 クソゲ クソみたい ばかやろう 馬鹿野郎 くたばれ きちがい キチガイ ちんこ チンコ まんこ マンコ ヤリマン セックス
  блять бляд хуй хуё хуев пизд ебать ебан ёбан мудак гандон пидор пидар долбоёб долбоеб залуп шлюх
`;

const othersAllowed = ["妈妈的", "媽媽的"];

// ======== 검사 ========

/** `[시씨]발` becomes 시발 and 씨발. */
function expand(word) {
  const choice = /\[([^\]]+)\]/.exec(word);
  if (!choice) return [word];
  const [whole, letters] = choice;
  return [...letters].flatMap((letter) => expand(word.slice(0, choice.index) + letter + word.slice(choice.index + whole.length)));
}
const words = (list) => list.trim().split(/\s+/).flatMap(expand);

/** Words with the same first letter. The pattern is made the first time a text has that letter, because each takes a while. */
function group(list, { first, body, before = "", after = "" }) {
  const groups = new Map();
  // Longest first: a long word can count where the short one inside it is part of an accepted word.
  for (const word of [...new Set(list)].sort((a, b) => b.length - a.length)) {
    groups.set(first(word), [...(groups.get(first(word)) ?? []), body(word)]);
  }
  return [...groups].map(([first, bodies]) => ({ first, source: `${before}(?:${bodies.join("|")})${after}` }));
}

// --- Hangul. A syllable is 가 + (lead * 21 + vowel) * 28 + tail. ---

const leads = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"];
const vowels = [..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"];
const tails = ["", ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
const joinedVowels = { ㅗㅏ: "ㅘ", ㅗㅐ: "ㅙ", ㅗㅣ: "ㅚ", ㅜㅓ: "ㅝ", ㅜㅔ: "ㅞ", ㅜㅣ: "ㅟ", ㅡㅣ: "ㅢ" };
const silentLead = leads.indexOf("ㅇ");

const firstCode = "가".charCodeAt(0);
const build = (lead, vowel, tail = 0) => String.fromCharCode(firstCode + (lead * 21 + vowel) * 28 + tail);
function take(syllable) {
  const code = syllable.charCodeAt(0) - firstCode;
  return { lead: Math.floor(code / 588), vowel: Math.floor((code % 588) / 28), tail: code % 28 };
}

/** 시ㅂㅏㄹ and ㅅ1발 become 시발. */
function compose(text) {
  return text
    .replace(/(?<=[ㄱ-ㅎ])[1il!|](?=[ㄱ-ㅎ가-힣])/g, "ㅣ")
    .replace(/([ㄱ-ㅎ])([ㅏ-ㅣ]{1,2})/g, (typed, lead, vowel) => {
      const [l, v] = [leads.indexOf(lead), vowels.indexOf(joinedVowels[vowel] ?? vowel[0])];
      return l < 0 ? typed : build(l, v) + (vowel.length > 1 && !joinedVowels[vowel] ? vowel[1] : "");
    })
    .replace(/([가-힣])([ㄱ-ㅎ])(?![ㅏ-ㅣ])/g, (typed, syllable, tail) => {
      const { lead, vowel, tail: taken } = take(syllable);
      const t = tails.indexOf(tail);
      return taken || t < 0 ? typed : build(lead, vowel, t);
    });
}

/** Enough to find a stretched word. Without an end, a text of 500 equal letters takes long. */
const repeated = "{1,9}";

/** 발 is also found as 발발 and 바아알. */
function stretched(letter) {
  if (!/[가-힣]/.test(letter)) return letter + repeated;
  const { lead, vowel, tail } = take(letter);
  const longer = `${build(silentLead, vowel)}*`;
  if (!tail) return letter + repeated + longer;
  return `(?:${letter}${repeated}|${build(lead, vowel)}${repeated}${longer}${build(silentLead, vowel, tail)})`;
}

function firstHangul([letter]) {
  if (!/[가-힣]/.test(letter)) return letter;
  const { lead, vowel, tail } = take(letter);
  return tail ? letter + build(lead, vowel) : letter;
}

const wordStart = "(?<![가-힣a-z0-9])";
const endings = "(?:들|아|야|이|은|는|을|를|네|놈|년|놈들|놈아|년아|들아|라|요)?";
const wordEnd = `${endings}(?![가-힣a-z0-9])`;

/**
 * Every space and punctuation mark becomes a space, and every other symbol a `_`. Nothing moves, so a place
 * found here is the same place in the text. This keeps the patterns small: large ones take seconds to prepare.
 */
const outline = (text) => text.replace(/[\s.,!?~…/·:;'"()\-–—]/g, " ").replace(/[^가-힣ㄱ-ㅣa-z0-9 ]/g, "_");

const isLoose = (word) => /^[ㄱ-ㅣ]+$/.test(word);

/** Digits and symbols may stand between the letters, but no space or punctuation. ㅈㄱㄴ is not ㅈㄴ. */
const joined = (word) => [...word].map(stretched).join(isLoose(word) ? "[_0-9]{0,4}" : "[_0-9ㄱ-ㅣ]{0,4}[a-z]?");
const spread = (word) => [...word].map(stretched).join("[ _0-9]{0,5}");

function groupKorean() {
  const [anywhere, atStart, alone] = [korean.anywhere, korean.atStart, korean.alone].map(words);
  const whole = new Set(words(koreanNeverSplit));
  const splittable = [...anywhere, ...atStart, ...alone].filter((word) => word.length > 1 && !whole.has(word));
  const [whenJoined, whenSpread] = [{ first: firstHangul, body: joined }, { first: firstHangul, body: spread }];
  return [
    ...group(anywhere, whenJoined),
    ...group(atStart, { ...whenJoined, before: wordStart }),
    ...group(alone, { ...whenJoined, before: wordStart, after: wordEnd }),
    // 다시 발매 is fine, so split words count only when nothing else is attached to them.
    ...group(splittable.filter((word) => !isLoose(word)), { ...whenSpread, before: wordStart, after: wordEnd }),
    ...group(splittable.filter(isLoose), { ...whenSpread, before: "(?<![가-힣a-z0-9ㄱ-ㅣ])", after: "(?![가-힣a-z0-9ㄱ-ㅣ])" }),
  ];
}

// --- Latin letters ---

const lookalikes = {
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ѕ: "s", ј: "j", ԁ: "d", ɡ: "g", ı: "i",
  α: "a", β: "b", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ß: "ss",
};

const standIns = {
  a: "a4@*", b: "b8", e: "e3*", g: "g9", i: "i1!|l*", l: "l1|", o: "o0*", s: "s5$", t: "t7+", u: "uv*@", z: "z2",
};

/** Letters of other scripts become `가`, and symbols that stand for no letter `_`. */
const latinOutline = (text) =>
  text.replace(/\s/g, " ").replace(/[^\x00-\x7f]/g, (char) => (/\p{L}/u.test(char) ? "가" : "_")).replace(/[^가a-z0-9 @*!|$+]/g, "_");

/** Doubled letters are one part of the pattern. As two they would make long rows of `$` very slow. */
const latinParts = (word) =>
  [...word.matchAll(/(.)\1*/g)].map(([letters]) => `[${standIns[letters[0]] ?? letters[0]}]${letters.length > 1 ? `{${letters.length},}` : "+"}`);
const latinJoined = (word) => latinParts(word).join(word.length > 3 ? "_{0,2}" : "");
const latinTight = (word) => latinParts(word).join("");
const latinSpread = (word) => [...word].join("[^가a-z0-9]{1,3}");

function groupLatin() {
  const [anywhere, atStart, alone] = [latin.anywhere, latin.atStart, latin.alone].map(words);
  const [before, after] = ["(?<![a-z0-9])", "(?![a-z0-9])"];
  const first = ([letter]) => standIns[letter] ?? letter;
  return [
    ...group(anywhere, { first, body: latinJoined }),
    ...group(atStart, { first, body: latinJoined, before }),
    ...group(alone, { first, body: latinTight, before, after: `s?${after}` }),
    ...group([...anywhere, ...atStart, ...alone].filter((word) => word.length > 3), { first: ([letter]) => letter, body: latinSpread, before, after }),
  ];
}

// --- Searching ---

const makeSearches = () => ({
  korean: { outline, groups: groupKorean(), allowed: new RegExp(koreanAllowed.join("|"), "g") },
  latin: {
    outline: latinOutline,
    groups: groupLatin(),
    allowed: new RegExp(latinAllowed.join("|"), "g"),
    // 455 and A55 are no words, even though digits can stand for letters.
    counts: (found) => found.replace(/[^a-z$@]/g, "").length > 1,
  },
  masked: { groups: masked.map(([first, source]) => ({ first, source })), allowed: /(?!)/g },
  others: { groups: group(words(others), { first: ([letter]) => letter, body: (word) => word }), allowed: new RegExp(othersAllowed.join("|"), "g") },
});

function search(text, { outline = (same) => same, groups, allowed, counts = () => true }) {
  const outlined = outline(text);
  const letters = new Set(outlined);
  let accepted;
  for (const group of groups) {
    if (![...group.first].some((letter) => letters.has(letter))) continue;
    const pattern = (group.pattern ??= new RegExp(group.source, "g"));
    pattern.lastIndex = 0;
    for (let match = pattern.exec(outlined); match; match = pattern.exec(outlined)) {
      const [from, to] = [match.index, match.index + match[0].length];
      const found = text.slice(from, to);
      accepted ??= [...text.matchAll(allowed)].map((word) => [word.index, word.index + word[0].length]);
      if (counts(found) && !accepted.some(([start, end]) => start <= from && to <= end)) return found.trim();
      pattern.lastIndex = from + 1;
    }
  }
  return null;
}

/** Full-width and circled letters become plain ones. Loose Korean letters stay as they are. */
function simplify(text) {
  return text.normalize("NFC")
    .replace(/[^ㄱ-ㅣ]+/gu, (part) => part.normalize("NFKC").toLowerCase())
    .replace(/[\u1100-\u1112]/g, (char) => leads[char.charCodeAt(0) - 0x1100])
    .replace(/[\u1161-\u1175]/g, (char) => vowels[char.charCodeAt(0) - 0x1161])
    .replace(/[\u11a8-\u11c2]/g, (char) => tails[char.charCodeAt(0) - 0x11a7]);
}

const toLatin = (text) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{ASCII}]/gu, (char) => lookalikes[char] ?? char).normalize("NFC");

/** Made for the first review, not whenever a Worker starts. */
let searches;

/** A swear word in a text, in simple lower-case letters, or null. */
export function findProfanity(text) {
  searches ??= makeSearches();
  const plain = simplify(text);
  return search(plain, searches.korean)
    ?? search(plain, searches.masked)
    ?? search(compose(plain), searches.korean)
    ?? search(toLatin(plain), searches.latin)
    ?? search(plain, searches.others);
}
