const common = (file, name) => ({ layer: 'jest', file: 'src/common/communicationSupport/' + file + '.test.js', name });
const component = (file, name) => ({ layer: 'jest', file: 'src/components/Board/CommunicationSupport/' + file + '.test.js', name });
const browser = (layer, name) => ({ layer, file: layer === 'full' ? 'e2e/specs/04-resilience-and-ux.spec.cjs' : 'e2e/run-receiver-b1.cjs', name });
const b1 = (id, name, expected, extra = []) => ({
  id, scenarios: [{ key: 'main', expected, tests: [
    common('receiverB1', name), browser('b1', id), ...extra
  ] }]
});
const preserve = (id, expected, tests, gap) => ({
  id, scenarios: [{ key: 'main', expected, tests, ...(gap ? { gap } : {}) }]
});
const deferred = (id, scope, tests) => ({
  id, scenarios: [{ key: 'main', deferred: true, expected: scope, tests }]
});
const names = component('ReceiverLoopPanel.people', 'real matcher presents same-name photos, confirms one and restores without a request');
const repair = component('ReceiverRepair.component', 'manual rewrite persists across unmount, cancel restores original, reconfirm preserves both records');
const reject = component('ExpressionLoopPanel.component', 'reject all cancels countdown and late AI without deleting images; undo needs manual playback');

module.exports = [
  b1('H01', 'H01 stores only an explicit available answer and keeps left and right independent',
    '饮品四种显式回答与未答分开，拒绝停播，两手独立，含糊否定保留核对', [
      reject, component('ReceiverDisplay.lifecycle', 'receiver group rejection invalidates a pending share and undo stays silent')
    ]),
  preserve('H02', '原图保留，歧义通过本地澄清主动确认', [
    browser('full', 'stop-or-finish-local-clarification'),
    component('CommunicationSupportPanel.component', 'shows a spoken clarification beside the original patient cards without replacing them'),
    component('CommunicationSupportPanel.component', 'a bare intent and food object stay in review even when both pictures match')
    , browser('full', 'batch2-H02'), common('expressionPipeline', 'offers distinct phone actions without selecting or replacing the original pictures')
  ]),
  b1('H03', 'H03 withdraws the matched occurrence and keeps ordinary negation through reopening',
    '改口只标对应位置，普通否定仍在，取消修订恢复原记录', [repair]),
  b1('H04', 'H04 keeps visual time, quantity, scope and step order in reopened snapshots',
    '时间、限量、杯水和两个动作的顺序具备不同图序，历史保留关系'),
  preserve('H05', '编辑保留名字和否定，取消恢复原句', [
    repair, names, common('receiverReading', 'real local matcher and text fallback preserve negation, whole actions, time and repeated names')
  ], '专用选区纠错留后续'),
  preserve('H06', '单件/总价双入口播完加 200ms 冷却才收音，保留重复报价且停止后不重开', [
    { layer: 'jest', file: 'src/components/ListenNumbers/ListenNumbersContext.test.js',
      name: 'dual price prompt waits for playback and cooldown, keeps repeated quotes, and never restarts after stop' },
    { layer: 'jest', file: 'src/components/ListenNumbers/ListenNumbers.h06.test.js',
      name: 'renders both 问这件 and 问总价 buttons, unlocks audio context, plays Cantonese-then-Mandarin WAV, and waits 200ms cooldown' },
    { layer: 'jest', file: 'src/components/ListenNumbers/ListenNumbers.h06.test.js',
      name: 'double-clicking stop in fixed footer slot stops playback/listening and never reopens microphone' },
    common('browserSpeech', 'SenseVoice keeps the manual-stop result handler alive and never auto-restarts after stop')
  ], '真机麦克风、SenseVoice 真实识别与双语自然音色听感待设备验收'),
  preserve('H07', '饮品文件夹选水并逐级返回，图序仍在', [
    browser('b1', 'H07'), browser('full', 'nested-return-keeps-output'),
    browser('full', 'batch2-H07'), { layer: 'jest', file: 'src/components/Care/CareExpressionBoard.test.js', name: 'keeps the text directory closed and preserves folder ancestry and output' }
  ]),
  b1('H08', 'H08 matches local Cantonese with recoverable source and protects whole names',
    '手输、粘贴、模拟转写走同一入口，保护否定、原文和同名', [
      names, component('ReceiverLoopPanel.component', 'keeps simulated Cantonese transcript editable while matching local equivalents')
      , common('dialectNormalization', 'produces real pictogram sequences end-to-end from Cantonese & Traditional caregiver sentences')
    ]),
  preserve('H09', '批准纠错可在单档复用，撤销后迟到记录不复活', [
    common('correctionMemory', 'reuses the latest approved replacement in the same workspace'),
    common('correctionMemory', 'revokes a single rule and clears the derived preference after stale replay')
  ]),
  preserve('H10', '情境可找回常用语，分类保留原意、不播报', [
    common('lifeContexts', 'custom contexts use exact matching and filter before quick-phrase ranking'),
    component('CommunicationManagementDialog.component', 'classifies locally, cancels without writes and filters existing favorites without speaking')
  ]),
  preserve('H11', '退格与清空依次撤销，恢复既有图卡', [{
    layer: 'jest', file: 'src/components/Board/Output/Output.undo.test.js',
    name: 'backspace and clear can be undone in reverse order without duplicate cards'
  }]),
  preserve('H12', '图库删卡保留历史等快照，撤销回原格', [
    common('galleryTileUndo', 'delete does not rewrite existing favorite, history, draft snapshots or media records'),
    common('galleryTileUndo', 'restores the original grid cell, including gaps and unrelated cells'),
    common('galleryTileUndo', 'a missing board or revoked permission cannot recreate the board or consume undo')
  ], '私图主动清除后重用历史收藏的跨入口复查'),
  preserve('H13', '长图单列、坏图占位、取消分享无下载', [
    common('communicationShare', 'keeps a single continuous vertical column for longer sequences without changing order'),
    common('communicationShare', 'draws every available image and keeps a placeholder on load failure'),
    common('browserCommunicationShare.lifecycle', 'native cancellation never downloads, while an active unsupported share retains its fallback'),
    common('browserCommunicationShare.lifecycle', 'P03 long image defaults to hiding synthetic private pictures'),
    component('ReceiverDisplay.lifecycle', 'one selected private occurrence is downloaded once and the preview resets')
  ]),
  preserve('H14', '解码后才判可用，坏图与检查中可区分，慢缓存不阻塞核心表达交互', [
    common('imageAvailability', 'embedded bytes must decode, and timeout differs from corruption'),
    common('imageAvailability', 'an uncached packaged picture is not reported as deleted or offline-ready'),
    common('browserImagePrecacheVerification', 'stalled CacheStorage reads time out to check-failed instead of blocking verification or preparation'),
    component('LocalSnapshotImage.component', 'a stalled CacheStorage lookup times out cleanly to packaged or unavailable fallback without hanging'),
    { layer: 'jest', file: 'src/components/Board/Symbol/Symbol.h14.test.js', name: 'renders readable fallback on broken image without blocking parent tile clicks, and recovers on valid source' },
    { layer: 'jest', file: 'src/components/Board/Symbol/Symbol.h14.test.js', name: 'stalled IndexedDB lookup never delays immediate packaged image rendering or expression clicks' },
    browser('full', 'batch4-H14')
  ], '旧缓存冷启动上的设备实测'),
  preserve('H15', '导入导出往返，重复及坏图保护旧数据', [
    common('savedPhraseManagement', 'round-trips the neutral export and accepts legacy Tuyujia JSON'),
    common('savedPhraseMaintenance', 'import preview counts duplicates, invalid records, missing private references without rebinding'),
    common('savedPhraseUse', 'capacity, duplicate text and read-only do not overwrite; retry succeeds'),
    common('savedPhraseMaintenance', 'imports 99 and 100 total phrases while refusing all of a 101 phrase batch')
  ]),
  preserve('H16', '高对比和隐藏项更新，末卡仍可点击，固定板保位置，360px 200% 设置完整可达无溢出', [
    component('CommunicationAccessibilityDialog.component', 'updates high contrast through the shared preferences contract'),
    component('CommunicationAccessibilityDialog.component', 'never lets the caregiver hide the last visible matching board'),
    component('CommunicationAccessibilityDialog.component', 'H16 keeps responsive header and updates font size, grid columns and S05 auto-read controls'),
    browser('full', 'output-last-card-360'),
    browser('full', 'batch4-H16'),
    common('pictogramOrdering', 'moves only expression tiles and keeps navigation positions stable')
  ]),
  preserve('H17', '模拟超时与丢 ACK 用原身份恢复，撤回阻止回填', [
    common('audioOutbox', 'retries the same chunk and commit after their ACKs are lost'),
    common('audioOutbox', 'a sealed revoked recording completes without delivering a transcript'),
    common('privatePersonAi', 'timeout retry identity stays stable after reconstruction but changes when same-name card changes')
  ], '真实扣费未验'),
  preserve('H18', '切段保持原图序，回到整句仍使用原快照', [
    component('ReceiverRepair.component', 'segment change invalidates pending share but still shares the whole original'),
    browser('full', 'fullscreen-portrait-landscape'), browser('full', 'batch2-H18'),
    component('ReceiverDisplay.component', 'magnifies one picture at a time and returns to the original sequence without replay')
  ]),
  b1('H19', 'H19 asks for a pictured answer only when the toilet action is an explicit question',
    '去厕所疑问有去与不去图区别，陈述无作答区'),
  preserve('H20', '本人可标记局部或整组，修复后仍可返回原句', [
    repair, browser('full', 'batch2-H20'),
    component('ReceiverDisplay.component', 'marks a repeated picture by occurrence and keeps cancel and whole-group repair distinct')
  ]),
  deferred('H21', '暂缓场景合成和轻动画，保留静态角色及递物方向', [
    common('expressionDraft', 'keeps the selected direction pictures and original cards across draft and history reopen')
  ]),
  preserve('H22', '主动选用既有常用语，漏否定的候选不得播报', [
    component('ExpressionLoopPanel.component', 'saved play and replay with an omitted negation never reach speech'),
    component('ExpressionLoopPanel.component', 'plays a saved phrase in one tap without replacing the current output')
  ], '自动模仿个人说话风格暂缓'),
  deferred('H23', '暂缓转发音频文件，保全当面发声、文本与长图', [
    browser('full', 'native-chinese-speech'),
    common('browserCommunicationShare', 'shares a selected expression as plain text'),
    common('browserCommunicationShare', 'renders and shares one ordered PNG with attribution-capable layout')
  ]),
  { id: 'H24', scenarios: [
    { key: 'a', expected: '固定布局使用原位置', gap: '按高频动态排序留后续',
      tests: [common('pictogramOrdering', 'uses fixed manual order by default and restores a saved override')] },
    { key: 'b', expected: '授权撤回锁定档案，旧档资料不可读取', gap: '家属远程准备图组、使用统计和覆盖偏好留后续',
      tests: [common('careNext', 'still stops all writes and locks the profile when access is revoked during upload'),
        common('careNext', 'never reads another account or the guest fallback after an account switch')] }
  ] },
  deferred('H25', '暂缓海外与其他语言版本，保全粤普原话和图卡身份', [
    common('receiverB1', 'H08 matches local Cantonese with recoverable source and protects whole names'), names
  ]),
  preserve('H26', '首卡即见可收起的跨类去重联想，S05 亲选图卡自动朗读默认关闭且可重置/取消', [
    component('ExpressionLoopPanel.component', 'adds a same-category next pictogram through the shared usage contract'),
    component('ExpressionLoopPanel.component', 'H26 shows collapsible cross-category suggestions on the first card without opening picture tools'),
    component('ExpressionLoopPanel.component', 'S05 auto-read stays off by default even with legacy candidateAutoplayDelaySeconds'),
    component('ExpressionLoopPanel.component', 'S05 when explicitly enabled resets on append and speaks selected tiles in order without confirming'),
    component('ExpressionLoopPanel.component', 'S05 cancels cleanly on backspace, clear, board switch, emergency, manual cancel and unmount'),
    common('pictogramSuggestions', 'H26 pairs drink with water, tea and milk across categories and dedupes repeated concepts'),
    common('selectedTileAutoRead', 'triggers once per round, resets on reschedule, pauses/resumes, cancels and disposes cleanly'),
    common('communicationPreferences', 'keeps S05 selected-tile auto-read off by default even with legacy delays')
  ], '真机浏览器/扫描键与实际音频冷启动待联调验收')
];
