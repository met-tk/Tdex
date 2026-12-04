/**
 * 书库与散页初始种子数据（全部内容遵循纯文本无 Emoji 规范）
 * 包含 4 张信物入口散页、4 张代表性普通散页，以及 4 本大容量多页示例书籍（另 4 本初始留空以演示 3D 场景翻页）
 */
export function createBlock(type, data = {}) {
  const uid = `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  if (type === 'heading') {
    return { id: uid, type: 'heading', level: data.level || 2, align: data.align || 'left', text: data.text || '' };
  }
  if (type === 'quote') {
    return { id: uid, type: 'quote', text: data.text || '', cite: data.cite || '' };
  }
  if (type === 'image') {
    return { id: uid, type: 'image', url: data.url || '', caption: data.caption || '' };
  }
  if (type === 'divider') {
    return { id: uid, type: 'divider', style: data.style || 'double' };
  }
  return { id: uid, type: 'paragraph', align: data.align || 'left', text: data.text || '' };
}

function makeSeedBlock(id, type, data = {}) {
  return { id, type, ...data };
}

const DEFAULT_SEED_CONTENT = {
  version: 1,
  updatedAt: '2026-12-01T12:00:00.000Z',
  customBooks: [],
  deletedBookIds: [],
  customSheets: [],
  deletedSheetIds: [],
  booksContent: {
    open_tl: {
      id: 'open_tl',
      title: '散页庭院总目与世界观卷',
      subtitle: 'Volume I · Archive of Tdex',
      paletteKey: 'emerald',
      ribbonColor: '#7d282b',
      pages: [
        {
          id: 'p_open_tl_1',
          chapterLabel: '卷首辞',
          blocks: [
            makeSeedBlock('b_otl_1_1', 'heading', { level: 1, align: 'center', text: '散页庭院总目与世界观卷' }),
            makeSeedBlock('b_otl_1_2', 'quote', {
              text: '所有未能及时寄出的稿纸与思绪，最终都会飘落回书桌的黑白格地砖之上，层层叠作温和的山丘。',
              cite: '庭院手札 · 序章',
            }),
            makeSeedBlock('b_otl_1_3', 'divider', { style: 'diamond' }),
            makeSeedBlock('b_otl_1_4', 'paragraph', {
              align: 'left',
              text: '这里是整座私人书房的空间索引册。桌面上共栖息着八本手工精装古籍，以及四百余张随时可以翻找、抽拉、叠放的手稿单页。',
            }),
            makeSeedBlock('b_otl_1_5', 'paragraph', {
              align: 'left',
              text: '当你点开任意一本书的右页，书脊便会伴随纸页翻动声延展为完整的对开阅览空间；若是一本尚未写就的空书，指尖只会轻轻掀起泛黄的纸角，替你预演尚未落笔的翻页余韵。',
            }),
          ],
        },
        {
          id: 'p_open_tl_2',
          chapterLabel: '守梦人',
          blocks: [
            makeSeedBlock('b_otl_2_1', 'heading', { level: 2, align: 'left', text: '书海中央的守梦人' }),
            makeSeedBlock('b_otl_2_2', 'image', {
              url: '/assets/schemes/oc_scheme_atelier_gouache.png',
              caption: '松软针织开衫与亚麻长枕之上，正于午后暖阳里浅眠。',
            }),
            makeSeedBlock('b_otl_2_3', 'paragraph', {
              align: 'left',
              text: '她习惯将刚干透的水彩稿、拆开或未拆封的信笺以及喝到一半的伯爵茶留在手边。四套可自由切换的肖像状态，分别对应清晨浅光、琥珀午后、黄昏微澜与深夜灯影中的四种神态。',
            }),
          ],
        },
        {
          id: 'p_open_tl_3',
          chapterLabel: '空间法度',
          blocks: [
            makeSeedBlock('b_otl_3_1', 'heading', { level: 2, align: 'left', text: '书巢与山丘的秩序' }),
            makeSeedBlock('b_otl_3_2', 'paragraph', {
              align: 'left',
              text: '地砖采用低调古典的暖象牙与曜石黑斜向交错铺就，留出数处呼吸留白口袋。西北侧的胡桃木双开间高书架依循格线静立，与地面藏书维持着一比一的日常尺度。',
            }),
            makeSeedBlock('b_otl_3_3', 'divider', { style: 'single' }),
            makeSeedBlock('b_otl_3_4', 'paragraph', {
              align: 'left',
              text: '你可以在桌面自由拾起任意合拢书籍并叠高至八层；越靠近镜头的上层书脊，也会在透视里呈现愈发真切的自然放大感。',
            }),
          ],
        },
        {
          id: 'p_open_tl_4',
          chapterLabel: '信物四笺',
          blocks: [
            makeSeedBlock('b_otl_4_1', 'heading', { level: 2, align: 'left', text: '四枚页角信物与四百散页' }),
            makeSeedBlock('b_otl_4_2', 'paragraph', {
              align: 'left',
              text: '最初只有夹着灰玫瑰丝带、水彩试色干叶、黄铜回形针与红蜡火漆的四张手稿亮着微光；如今整片纸海上的每一张毛边单页，都可以承载独立的短记、灵感草图或外部链接档案。',
            }),
            makeSeedBlock('b_otl_4_3', 'quote', {
              text: '每一张散落纸背的质地虽各不相同，但翻开之后，文字与排版完全顺从作者当下的心意。',
              cite: '编制记',
            }),
          ],
        },
        {
          id: 'p_open_tl_5',
          chapterLabel: '器物图录',
          blocks: [
            makeSeedBlock('b_otl_5_1', 'heading', { level: 2, align: 'left', text: '案头八器与光影昼夜' }),
            makeSeedBlock('b_otl_5_2', 'image', {
              url: '/assets/stage1/prop-pocket-watch.png',
              caption: '铜壳怀表：记录昼夜切换之间的日光倾斜与尘埃漂浮。',
            }),
            makeSeedBlock('b_otl_5_3', 'paragraph', {
              align: 'left',
              text: '琉璃墨水瓶与白鹅毛笔、瓷质梅花调色盘、红茶茶盏、旧金丝圆框眼镜、干制银杏叶钥匙……这些器物与纸页共享实时接触阴影与微凸浮雕法线。',
            }),
          ],
        },
        {
          id: 'p_open_tl_6',
          chapterLabel: '尾记',
          blocks: [
            makeSeedBlock('b_otl_6_1', 'heading', { level: 2, align: 'left', text: '给每一位拾页而来的访客' }),
            makeSeedBlock('b_otl_6_2', 'paragraph', {
              align: 'left',
              text: '本书册自身支持无限续写章节，只需切换到右上方的编辑模式，就能增删段落、拖拽编排顺序、上传画作，或者在后台一键将 Markdown 手稿整卷灌入。',
            }),
            makeSeedBlock('b_otl_6_3', 'divider', { style: 'double' }),
            makeSeedBlock('b_otl_6_4', 'quote', {
              text: '愿你在翻页的沙沙声里，找到属于自己的安静角落。',
              cite: 'Volume I · End of Scroll',
            }),
          ],
        },
      ],
    },
    open_br: {
      id: 'open_br',
      title: '半厚涂水粉与光影手记',
      subtitle: 'Volume II · Gouache, Shadows & Relief',
      paletteKey: 'burgundy',
      ribbonColor: '#8d6c3c',
      pages: [
        {
          id: 'p_open_br_1',
          chapterLabel: '色彩哲学',
          blocks: [
            makeSeedBlock('b_obr_1_1', 'heading', { level: 1, align: 'center', text: '半厚涂水粉与光影手记' }),
            makeSeedBlock('b_obr_1_2', 'paragraph', {
              align: 'left',
              text: '本卷记录画室内的矿物颜料调配方式，以及如何让二维手绘笔触在三维俯视镜头下仍旧保有一致的纸张肌理与温度。',
            }),
            makeSeedBlock('b_obr_1_3', 'quote', {
              text: '放弃纯黑压暗，改用烘焙胡桃棕与灰蓝环境色互染，阴影便有了木质书房的温度。',
              cite: '配色日记 · 第十二页',
            }),
          ],
        },
        {
          id: 'p_open_br_2',
          chapterLabel: '矿物色盘',
          blocks: [
            makeSeedBlock('b_obr_2_1', 'heading', { level: 2, align: 'left', text: '低饱和度矿物暖调' }),
            makeSeedBlock('b_obr_2_2', 'image', {
              url: '/assets/stage1/prop-watercolor-kit.png',
              caption: '画室瓷盘常备色系：生赭、暖象牙、熟褐、鼠尾草绿与灰靛青。',
            }),
            makeSeedBlock('b_obr_2_3', 'paragraph', {
              align: 'left',
              text: '白日午后以温润杏仁金作斜射主光，黄昏时加入暮橙与旧玫瑰紫灰过渡，深夜则只余台灯与书架暗处的一盏微灯守候。',
            }),
          ],
        },
        {
          id: 'p_open_br_3',
          chapterLabel: '水粉重塑',
          blocks: [
            makeSeedBlock('b_obr_3_1', 'heading', { level: 2, align: 'left', text: '各向异性笔触重塑法则' }),
            makeSeedBlock('b_obr_3_2', 'paragraph', {
              align: 'left',
              text: '沿着衣褶与长发的切向结构张量扫过椭圆 Kuwahara 笔触，把生硬的数字线稿融化为厚实沉稳的色块，再对五官与发梢做细笔保护。',
            }),
            makeSeedBlock('b_obr_3_3', 'divider', { style: 'single' }),
            makeSeedBlock('b_obr_3_4', 'paragraph', {
              align: 'left',
              text: '只有当人物、散页与地面石砖维持相近的哑光粗糙度区间时，整张画面才不会出现漂浮的塑料反光。',
            }),
          ],
        },
        {
          id: 'p_open_br_4',
          chapterLabel: '轮廓浮雕',
          blocks: [
            makeSeedBlock('b_obr_4_1', 'heading', { level: 2, align: 'left', text: '双层接触阴影与斜光法线' }),
            makeSeedBlock('b_obr_4_2', 'paragraph', {
              align: 'left',
              text: '从透明剪影自动提取有向距离场（SDF）隆起曲面，贴近地面的部分铺一层极窄的接触闭塞暗影，再随太阳方位角拉出一层柔软长影，使平面立绘在桌面上拥有真实的厚度与份量。',
            }),
          ],
        },
        {
          id: 'p_open_br_5',
          chapterLabel: '昼夜四时',
          blocks: [
            makeSeedBlock('b_obr_5_1', 'heading', { level: 2, align: 'left', text: '四时光影观察表' }),
            makeSeedBlock('b_obr_5_2', 'paragraph', {
              align: 'left',
              text: '清晨薄雾（Morning Mist）：天光清冷透明，影子短促浅淡；午后暖阳（Afternoon Sun）：日光长斜，木纹与金箔温热发光；琥珀黄昏（Amber Dusk）：晚霞漫入，暗角深邃；静夜微澜（Midnight Study）：墨蓝夜色覆盖四隅，唯有案心一点聚光。',
            }),
          ],
        },
        {
          id: 'p_open_br_6',
          chapterLabel: '画论摘录',
          blocks: [
            makeSeedBlock('b_obr_6_1', 'heading', { level: 2, align: 'left', text: '待补充的新绘卷栏' }),
            makeSeedBlock('b_obr_6_2', 'paragraph', {
              align: 'left',
              text: '本页保留为画作草图与上色思路扩充位，随时可通过上方编辑开关或后台批量导入更新更多作品展示与技术拆解。',
            }),
          ],
        },
      ],
    },
    left_bottom: {
      id: 'left_bottom',
      title: '负和声与夜曲草稿集',
      subtitle: 'Volume III · Negative Harmony Sketchbook',
      paletteKey: 'prussian',
      ribbonColor: '#8d6c3c',
      pages: [
        {
          id: 'p_lb_1',
          chapterLabel: '五度圈轴线',
          blocks: [
            makeSeedBlock('b_lb_1_1', 'heading', { level: 1, align: 'center', text: '负和声与夜曲草稿集' }),
            makeSeedBlock('b_lb_1_2', 'quote', {
              text: '当主音与属音之间画下一条对称轴，明朗的大调进行便会折射出温和却略带忧郁的倒影。',
              cite: '乐理笔记本 · 扉页',
            }),
            makeSeedBlock('b_lb_1_3', 'paragraph', {
              align: 'left',
              text: '桌面上散落的部分手稿纸角，绘有十二平均律五度圈与对角对称连线，用来推演属七和弦镜像映射后的温柔下行色彩。',
            }),
          ],
        },
        {
          id: 'p_lb_2',
          chapterLabel: '对称映射',
          blocks: [
            makeSeedBlock('b_lb_2_1', 'heading', { level: 2, align: 'left', text: '以 C - G 中轴为准的镜像置换' }),
            makeSeedBlock('b_lb_2_2', 'paragraph', {
              align: 'left',
              text: '将自然大调音阶沿 C-G 中心线翻转：C 对 G，D 对 F，E 对降E，A 对降B，B 对降A。原本明亮向上的导音张力，化作从属小和弦滑向主和弦的柔和叹息。',
            }),
            makeSeedBlock('b_lb_2_3', 'divider', { style: 'single' }),
            makeSeedBlock('b_lb_2_4', 'paragraph', {
              align: 'left',
              text: '在雨夜书房的小钢琴声部里，这种柔和的色彩暗转尤其适合配器弦乐与长笛泛音。',
            }),
          ],
        },
        {
          id: 'p_lb_3',
          chapterLabel: '钢琴速写',
          blocks: [
            makeSeedBlock('b_lb_3_1', 'heading', { level: 2, align: 'left', text: '雨夜八小节动机记录' }),
            makeSeedBlock('b_lb_3_2', 'paragraph', {
              align: 'left',
              text: '右手保持三连音分散和弦，每小节最后半拍轻柔延留；左手低音以五度空弦托底，在第四小节悄悄转向小属和弦的替代进行。',
            }),
          ],
        },
        {
          id: 'p_lb_4',
          chapterLabel: '声景配比',
          blocks: [
            makeSeedBlock('b_lb_4_1', 'heading', { level: 2, align: 'left', text: '书房氛围白噪清单' }),
            makeSeedBlock('b_lb_4_2', 'paragraph', {
              align: 'left',
              text: '细密纸张摩挲声、微弱炭笔走纸声、窗外隔着木窗棂的秋雨声，以及旧座钟每分钟一次的温和摆动。',
            }),
          ],
        },
        {
          id: 'p_lb_5',
          chapterLabel: '余音',
          blocks: [
            makeSeedBlock('b_lb_5_1', 'heading', { level: 2, align: 'left', text: '未完乐段待续' }),
            makeSeedBlock('b_lb_5_2', 'paragraph', {
              align: 'left',
              text: '欢迎直接在此页增写更多乐谱笔记、贴入五线谱草图或扩展个人曲目清单。',
            }),
          ],
        },
      ],
    },
    right_emerald: {
      id: 'right_emerald',
      title: '植物标本与远行博物志',
      subtitle: 'Volume IV · Herbarium & Travels',
      paletteKey: 'emerald',
      ribbonColor: '#7d282b',
      pages: [
        {
          id: 'p_re_1',
          chapterLabel: '卷首',
          blocks: [
            makeSeedBlock('b_re_1_1', 'heading', { level: 1, align: 'center', text: '植物标本与远行博物志' }),
            makeSeedBlock('b_re_1_2', 'image', {
              url: '/assets/stage1/prop-pressed-botanicals.png',
              caption: '挟在厚精装页间的尤加利细枝与浅杏茶花。',
            }),
            makeSeedBlock('b_re_1_3', 'paragraph', {
              align: 'left',
              text: '每趟短途散步归来，衣袋或素描本夹层里总会多出几片落叶或枯枝。用吸墨水粉纸压平风干后，它们便顺理成章地成为画室档案的一部分。',
            }),
          ],
        },
        {
          id: 'p_re_2',
          chapterLabel: '银杏金钥',
          blocks: [
            makeSeedBlock('b_re_2_1', 'heading', { level: 2, align: 'left', text: '十月末的银杏与铜钥' }),
            makeSeedBlock('b_re_2_2', 'paragraph', {
              align: 'left',
              text: '深秋图书馆台阶旁捡到的两片扇形叶，边缘尚留着淡淡枯绿。和旧书箱的黄铜小钥匙用麻绳系在一起，刚好压住容易卷曲的便签页角。',
            }),
          ],
        },
        {
          id: 'p_re_3',
          chapterLabel: '茶水笔记',
          blocks: [
            makeSeedBlock('b_re_3_1', 'heading', { level: 2, align: 'left', text: '红茶染纸与干燥时光' }),
            makeSeedBlock('b_re_3_2', 'paragraph', {
              align: 'left',
              text: '用秋摘大吉岭茶汤与少许咖啡淡扫绵纸边缘，再压上一枚未干透的冷压印痕，能够长久保留温和沉静的旧档色泽。',
            }),
          ],
        },
        {
          id: 'p_re_4',
          chapterLabel: '星象手记',
          blocks: [
            makeSeedBlock('b_re_4_1', 'heading', { level: 2, align: 'left', text: '冬夜行路星图观察' }),
            makeSeedBlock('b_re_4_2', 'paragraph', {
              align: 'left',
              text: '猎户座与天狼星升起于东南地平线之际，也是年末整理画册与设定大纲最安静的季节。',
            }),
          ],
        },
        {
          id: 'p_re_5',
          chapterLabel: '索引',
          blocks: [
            makeSeedBlock('b_re_5_1', 'heading', { level: 2, align: 'left', text: '标本补录区' }),
            makeSeedBlock('b_re_5_2', 'paragraph', {
              align: 'left',
              text: '可通过编辑器继续追加采样地点、植物照片卡片与野外写生记录。',
            }),
          ],
        },
      ],
    },
    left_top: { id: 'left_top', title: '未启封草稿册（左栈上卷）', subtitle: 'Blank Volume · Interactive 3D Flip Demo', paletteKey: 'burgundy', ribbonColor: '#6d2326', pages: [] },
    bl_bronze: { id: 'bl_bronze', title: '铜褐空白手记册', subtitle: 'Blank Volume · Interactive 3D Flip Demo', paletteKey: 'bronze', ribbonColor: '#6d2326', pages: [] },
    tr_bottom: { id: 'tr_bottom', title: '深绿待写画谱（右上底层）', subtitle: 'Blank Volume · Interactive 3D Flip Demo', paletteKey: 'emerald', ribbonColor: '#7d282b', pages: [] },
    tr_top: { id: 'tr_top', title: '酒红待写手账（右上顶卷）', subtitle: 'Blank Volume · Interactive 3D Flip Demo', paletteKey: 'burgundy', ribbonColor: '#8d6c3c', pages: [] },
  },
  sheetsContent: {
    'portal-about': {
      id: 'portal-about',
      title: '关于与人物设定档案',
      subtitle: 'Chapter I · Origin Character Lore',
      blocks: [
        makeSeedBlock('b_pa_1', 'heading', { level: 1, align: 'center', text: '关于与人物设定档案' }),
        makeSeedBlock('b_pa_2', 'quote', {
          text: '所有未写完的梦，都会落成身旁温热的纸页。',
          cite: 'Chapter I · 灰玫瑰丝带信物笺',
        }),
        makeSeedBlock('b_pa_3', 'image', {
          url: '/assets/stage1/entry-about.png',
          caption: '人物设定卡原件：以低饱和矿物水粉描绘的散页守梦人。',
        }),
        makeSeedBlock('b_pa_4', 'paragraph', {
          align: 'left',
          text: '这里是一座由手稿、草图与旧书堆叠而成的私人创作庭院。每一位到访的朋友，都可以通过右上角的切换图标，观察四组不同光影心境下的角色设定。',
        }),
        makeSeedBlock('b_pa_5', 'divider', { style: 'single' }),
        makeSeedBlock('b_pa_6', 'paragraph', {
          align: 'left',
          text: '庭院里的每一张散落书页、桌面上每一本精装册都已支持独立点击查看与模块化内容编排。',
        }),
      ],
    },
    'portal-gallery': {
      id: 'portal-gallery',
      title: '插画与作品集画廊',
      subtitle: 'Chapter II · Selected Paintings & Studies',
      blocks: [
        makeSeedBlock('b_pg_1', 'heading', { level: 1, align: 'center', text: '插画与作品集画廊' }),
        makeSeedBlock('b_pg_2', 'quote', {
          text: '以哑光笔触留住空气的温度，不设边框。',
          cite: 'Chapter II · 水彩试色与干叶笺',
        }),
        makeSeedBlock('b_pg_3', 'image', {
          url: '/assets/stage1/entry-gallery.png',
          caption: '插画入口手稿原貌，夹着干燥尤加利叶与淡彩试色条。',
        }),
        makeSeedBlock('b_pg_4', 'paragraph', {
          align: 'left',
          text: '收录个人原创插画、角色视觉图与光影色彩小稿。偏爱低至中饱和度的矿物粉彩过渡，让暖光与冷影在棉纸纹路间自然渗透。',
        }),
        makeSeedBlock('b_pg_5', 'paragraph', {
          align: 'left',
          text: '后续新作可以直接在编辑态中上传本地图片或填写作品外链地址，实时增添新的展陈卡片与配文。',
        }),
      ],
    },
    'portal-notes': {
      id: 'portal-notes',
      title: '手札随笔与创作日志',
      subtitle: 'Chapter III · Marginalia & Daily Notes',
      blocks: [
        makeSeedBlock('b_pn_1', 'heading', { level: 1, align: 'center', text: '手札随笔与创作日志' }),
        makeSeedBlock('b_pn_2', 'quote', {
          text: '在草稿纸的折角处，藏着比成品更诚实的笔迹。',
          cite: 'Chapter III · 黄铜回形针便签',
        }),
        makeSeedBlock('b_pn_3', 'paragraph', {
          align: 'left',
          text: '这里存放着不成体系的绘画复盘、配色笔记、音乐和弦小节摘录与日常随想。比起规整的长文，更像夹在回形针下随时抽出来看的一叠便签。',
        }),
        makeSeedBlock('b_pn_4', 'divider', { style: 'diamond' }),
        makeSeedBlock('b_pn_5', 'paragraph', {
          align: 'left',
          text: '如果你有大量零散的随笔 Markdown 文件，还可以打开后台管理面板一键批量分发写入空闲散页中。',
        }),
      ],
    },
    'portal-contact': {
      id: 'portal-contact',
      title: '联络与社交信笺',
      subtitle: 'Chapter IV · Correspondence & Links',
      blocks: [
        makeSeedBlock('b_pc_1', 'heading', { level: 1, align: 'center', text: '联络与社交信笺' }),
        makeSeedBlock('b_pc_2', 'quote', {
          text: '若你拾起这页带火漆印的信纸，欢迎捎来远方的回音。',
          cite: 'Chapter IV · 蜂蜡火漆信笺',
        }),
        makeSeedBlock('b_pc_3', 'image', {
          url: '/assets/stage1/prop-wax-seal-letter.png',
          caption: '蜂蜡火漆印章与双折信封。',
        }),
        makeSeedBlock('b_pc_4', 'paragraph', {
          align: 'left',
          text: '无论是插画约稿交流、世界观联动企划、友链互换，还是单纯想留下一句观展感想，都可以在此处填写公开邮箱与主页链接。',
        }),
      ],
    },
    'sheet-001': {
      id: 'sheet-001',
      title: '一张午后随笔草稿',
      subtitle: 'Loose Leaf Archive · No. 001',
      blocks: [
        makeSeedBlock('b_s1_1', 'heading', { level: 2, align: 'left', text: '午后书房光影记录 #001' }),
        makeSeedBlock('b_s1_2', 'paragraph', {
          align: 'left',
          text: '今天试着把胡桃木书架与黑白格石砖之间的光影比例重新调准了一次，靠窗这一侧高光偏暖，靠内一侧木质阴面则借了一点点环境天光反射。',
        }),
        makeSeedBlock('b_s1_3', 'quote', {
          text: '随手放在纸堆最边缘的一页，也能成为某个长篇故事的引子。',
          cite: '2026.12 · Sketch Desk',
        }),
      ],
    },
    'sheet-008': {
      id: 'sheet-008',
      title: '和声练习残页',
      subtitle: 'Loose Leaf Archive · No. 008',
      blocks: [
        makeSeedBlock('b_s8_1', 'heading', { level: 2, align: 'left', text: '负和声代换小记' }),
        makeSeedBlock('b_s8_2', 'paragraph', {
          align: 'left',
          text: '试听 IVm6 -> Iadd9 替代常规 II-V-I 终止式：上声部保持半音下行，配合轻柔钢片琴音色非常贴近深夜静谧的书房氛围。',
        }),
      ],
    },
    'sheet-019': {
      id: 'sheet-019',
      title: '调色试纸备忘',
      subtitle: 'Loose Leaf Archive · No. 019',
      blocks: [
        makeSeedBlock('b_s19_1', 'heading', { level: 2, align: 'left', text: '开衫织物暖白配方' }),
        makeSeedBlock('b_s19_2', 'paragraph', {
          align: 'left',
          text: '基底采用暖燕麦灰白，褶皱沟壑轻扫微量烧赭与熟褐混合色，千万不要掺纯冷蓝，否则针织毛线的蓬松手感会变硬。',
        }),
      ],
    },
    'sheet-032': {
      id: 'sheet-032',
      title: '待读书目短签',
      subtitle: 'Loose Leaf Archive · No. 032',
      blocks: [
        makeSeedBlock('b_s32_1', 'heading', { level: 2, align: 'left', text: '入冬案头选书单' }),
        makeSeedBlock('b_s32_2', 'paragraph', {
          align: 'left',
          text: '第一本重温古典装帧与手工纸艺史，第二本收集植物图谱排版案例，余下的散页空间随时可以补充心得。',
        }),
      ],
    },
  },
};

export function createEmptySeedClone() {
  return JSON.parse(JSON.stringify(DEFAULT_SEED_CONTENT));
}
