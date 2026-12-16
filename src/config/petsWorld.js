// 像素小镇的宠物：在广场南侧的宠物角领养，跟随玩家散步，每天抚摸一次涨亲密。
// 和主游戏 src/config/pets.js 互不读写（存档键、货币、数值都独立）。

export const worldPets = [
  {
    id: 'shiba',
    name: '柴犬豆豆',
    icon: '🐕',
    price: 120,
    color: '#d99a52',
    hello: '豆豆围着你转了一圈，尾巴摇得像小风车。',
    stages: [
      { min: 0, text: '豆豆跟在身后，好奇地东张西望。' },
      { min: 20, text: '豆豆小跑着追上你，耳朵一抖一抖。' },
      { min: 50, text: '豆豆把最爱的树枝叼到你脚边。' },
      { min: 90, text: '豆豆靠着你坐下，眯起眼睛晒太阳。' },
    ],
  },
  {
    id: 'cat',
    name: '橘猫团团',
    icon: '🐈',
    price: 180,
    color: '#e8a952',
    hello: '团团从纸箱里探出头，打了个哈欠。',
    stages: [
      { min: 0, text: '团团踩着碎步跟在后面，尾巴竖得笔直。' },
      { min: 20, text: '团团蹭了蹭你的裤腿，呼噜声很轻。' },
      { min: 50, text: '团团跳上长椅，占了你旁边的位置。' },
      { min: 90, text: '团团蜷在你脚边睡着了，肚皮一起一伏。' },
    ],
  },
  {
    id: 'bunny',
    name: '白兔雪球',
    icon: '🐇',
    price: 240,
    color: '#f2e9e4',
    hello: '雪球竖起长耳朵，轻轻蹦了一步。',
    stages: [
      { min: 0, text: '雪球一蹦一跳地跟着，偶尔停下来嗅嗅草。' },
      { min: 20, text: '雪球把鼻子凑到你手心，胡须一翘一翘。' },
      { min: 50, text: '雪球绕着你蹦了两圈，像在邀请你追它。' },
      { min: 90, text: '雪球安心地趴在你的影子里，耳朵软软地垂着。' },
    ],
  },
];

/** 每天抚摸增加的亲密度。 */
export const PET_BOND_PER_DAY = 5;

/** 亲密度上限。 */
export const PET_BOND_MAX = 100;

/** 按亲密度取对应阶段台词。 */
export function petStageLine(pet, bond) {
  let line = pet.stages[0].text;
  for (const stage of pet.stages) {
    if (bond >= stage.min) line = stage.text;
  }
  return line;
}
