# Changelog

## [3.8.1](https://github.com/epifanovmd/anchor-list/compare/v3.8.0...v3.8.1) (2026-12-28)


### Bug Fixes

* **layout:** строки не ложатся внахлёст, если список измерен под уменьшенным экраном ([3ecb04d](https://github.com/epifanovmd/anchor-list/commit/3ecb04d4a79aca8b897d5ccd3900230a37cf3bf7))

# [3.8.0](https://github.com/epifanovmd/anchor-list/compare/v3.7.0...v3.8.0) (2026-12-28)


### Bug Fixes

* **layout:** anchoredEndSpace учитывает подвал под якорем ([6f05f88](https://github.com/epifanovmd/anchor-list/commit/6f05f886e3e15008b37368e32a4435fe188f8c42))
* **layout:** строка, поднятая anchoredEndSpace, стоит на месте, пока под ней растёт ответ ([b06b0a7](https://github.com/epifanovmd/anchor-list/commit/b06b0a724cb81ce8887cd7a38859e50c9f2488f0))
* **mvcp:** список с шапкой не вздрагивает на её высоту при вставке, стоя в самом верху ([267ca30](https://github.com/epifanovmd/anchor-list/commit/267ca308927985efc61a5b70199e68b4739c1e08))


### Features

* **scroll:** growth: "follow" — лента ровно едет за растущей строкой у конца ([2a27246](https://github.com/epifanovmd/anchor-list/commit/2a2724656434f93de3a4eee4f305421be34b4f8d))

# [3.7.0](https://github.com/epifanovmd/anchor-list/compare/v3.6.0...v3.7.0) (2026-12-26)


### Bug Fixes

* **mvcp:** вставка сразу после открытия держит строку на месте ([14831c8](https://github.com/epifanovmd/anchor-list/commit/14831c89497de8e268e040c262eaf19cb8374c82))
* **perf:** на Android замер не принимает законный сдвиг и монтирование за рывок ([d581371](https://github.com/epifanovmd/anchor-list/commit/d58137161432410e8fa114b097c4e97341e40c76))
* **scroll:** переход к сообщению при открытой клавиатуре не уводит его под неё ([548f135](https://github.com/epifanovmd/anchor-list/commit/548f1353609cef97df7b35d9c52117b30f444eb8))


### Features

* **perf:** замер видит экран — рывки, путь данных, переходы и кадры UI-потока ([4acaa2a](https://github.com/epifanovmd/anchor-list/commit/4acaa2a304e9c31a0c2e9266e99e1228e0a2a4f2))

# [3.6.0](https://github.com/epifanovmd/anchor-list/compare/v3.5.0...v3.6.0) (2026-12-26)


### Bug Fixes

* **example:** замер сдвига на Android не принимает рассинхрон за движение ([8fdeb6b](https://github.com/epifanovmd/anchor-list/commit/8fdeb6b31f5d8cc33d17a9ee2b41f872ced5117c))
* **layout:** вставка между строками с зазором не роняет низ чата на этот зазор ([268c3fd](https://github.com/epifanovmd/anchor-list/commit/268c3fd82a602c3d54a11835082961c3ed4e69e7))
* **layout:** короткий чат не дёргается при вставке, удалении и ходе клавиатуры ([14ac0a1](https://github.com/epifanovmd/anchor-list/commit/14ac0a153f21a805f256477a12a0a30fcffc47fe))
* **layout:** повторно открытый список с sizeCache уезжал на первом жесте ([1bc82c7](https://github.com/epifanovmd/anchor-list/commit/1bc82c75089d02aae196a83bf43d8e376946c4e3))
* **layout:** сообщение при открытой клавиатуре не подбрасывает короткий чат ([bf65e9e](https://github.com/epifanovmd/anchor-list/commit/bf65e9ed59b30b5d6bc2cbca6a527ea56c94de43))
* слоты списка принимают обычный FC, порог конца описан в долях вьюпорта ([333ff6b](https://github.com/epifanovmd/anchor-list/commit/333ff6b737b8538d949e06ac03d4e76af41c46bf))


### Features

* **example:** восемь стендов вместо пятнадцати и настройка на каждый проп ([e4c8fbb](https://github.com/epifanovmd/anchor-list/commit/e4c8fbb1794791b426850f00447cd1053ded5d3d))
* **example:** вставка и удаление посреди видимой области в любом месте ленты ([10d2ad0](https://github.com/epifanovmd/anchor-list/commit/10d2ad0060f71baa964083d260efc3c38d4287f1))

# [3.5.0](https://github.com/epifanovmd/anchor-list/compare/v3.4.1...v3.5.0) (2026-12-26)


### Bug Fixes

* **scroll:** клавиатура, правка и удаление не сбивают ленту с места ([a5e9047](https://github.com/epifanovmd/anchor-list/commit/a5e90472059a84e98b6003b8a033868b9c2478e0))
* **scroll:** многострочное сообщение после отправки оставалось под панелью ([e43150e](https://github.com/epifanovmd/anchor-list/commit/e43150ebc65d3da1a60a65e3328f3ede0ca22472))
* **scroll:** на занятом телефоне прыжок и клавиатура не сбивают ленту ([7bc788b](https://github.com/epifanovmd/anchor-list/commit/7bc788b7ff67d3680c353ac06f396348281b3d20))
* **scroll:** прыжок и правки ленты встают точно на Android ([c677b3e](https://github.com/epifanovmd/anchor-list/commit/c677b3e489127520be39b8a23b1c16e2e82d5952))


### Features

* **example:** стенд отправки многострочного сообщения ([a487204](https://github.com/epifanovmd/anchor-list/commit/a487204c281445e2a51479df75405153b690fb06))
* **layout:** соседи плавно раздвигаются под вставку и съезжаются после удаления ([4548457](https://github.com/epifanovmd/anchor-list/commit/45484574554c46a00f634b2c8d1283c2762f131d))

## [3.4.1](https://github.com/epifanovmd/anchor-list/compare/v3.4.0...v3.4.1) (2026-12-25)


### Bug Fixes

* **scroll:** переход к сообщению на Android изредка не начинался ([620da47](https://github.com/epifanovmd/anchor-list/commit/620da47370a85ff3082dc6c4c8944e5c05df835e))
* **scroll:** переходы вверх, вниз и к сообщению встают точно на место ([f9b7ead](https://github.com/epifanovmd/anchor-list/commit/f9b7ead3d1bf25449f19f6e7e3ad4b9dbc584865))

# [3.4.0](https://github.com/epifanovmd/anchor-list/compare/v3.3.0...v3.4.0) (2026-12-25)


### Bug Fixes

* **layout:** на Android раскрытие сообщения начиналось с кадра назад ([d781296](https://github.com/epifanovmd/anchor-list/commit/d7812969088aff15dcb81d48696ba99e9d01ee92))
* **mvcp:** лента, вернувшаяся к концу, не доезжала несколько точек ([834f7c4](https://github.com/epifanovmd/anchor-list/commit/834f7c4ae30332bbd994a3ac2998fe341d44f508))
* **scroll:** анимированный переход едет один раз, без доводки в конце ([49b61d9](https://github.com/epifanovmd/anchor-list/commit/49b61d9829c29d1d0527e5eb0cbe49e5b65ee4b8))
* **scroll:** возврат к концу посреди ответа не доезжал на строку ([33c08a9](https://github.com/epifanovmd/anchor-list/commit/33c08a97a3434bad123cfa5e3d8e80bc1041e04d))
* **sticky:** аватар растущего сообщения моргал у нижней кромки ([c552f0f](https://github.com/epifanovmd/anchor-list/commit/c552f0f91fef28feed4562c674373b55a697704f))


### Features

* **example:** стенд стриминга и смены размеров ([0863e98](https://github.com/epifanovmd/anchor-list/commit/0863e98144cfc9ffaef66690d5e0f492479121a4))
* **layout:** плавное изменение размера строк и ответ, растущий по частям ([430019a](https://github.com/epifanovmd/anchor-list/commit/430019a68549df363d12c3779d6b2fbaf0515610))

# [3.3.0](https://github.com/epifanovmd/anchor-list/compare/v3.2.0...v3.3.0) (2026-12-25)


### Bug Fixes

* **layout:** строка за кадром меряется сразу настоящей высотой ([762c72e](https://github.com/epifanovmd/anchor-list/commit/762c72ea24fddce3903807e0d96c2b9ee9bc7d78))
* **mvcp:** вставка в стоящей ленте сдвигает один раз и точно ([dce887f](https://github.com/epifanovmd/anchor-list/commit/dce887f8b99ca6b9818671d6c2ccdae0741b885c))
* **mvcp:** вставка держится и без компенсации размеров ([78ffcf2](https://github.com/epifanovmd/anchor-list/commit/78ffcf2661030adc67dd9758fa21d9703eccdfe8))
* живой чат — лента не дёргается под пальцем и доезжает до новых сообщений ([ba5d760](https://github.com/epifanovmd/anchor-list/commit/ba5d7605357041341dc5675fc8307db0b4430186))
* поведение на Android как на iOS, переходы не промахиваются ([0f7a700](https://github.com/epifanovmd/anchor-list/commit/0f7a7002876aec176eb395414d2b9a46897f20a5))


### Features

* **example:** кнопка к концу и статусы одинаковы на обеих платформах ([fa5a8dc](https://github.com/epifanovmd/anchor-list/commit/fa5a8dc84c38a23623a16f8ae9a468d80412aab1))
* **example:** стенд живого чата ([b1caf98](https://github.com/epifanovmd/anchor-list/commit/b1caf98fc9d51f420c344d738ff250fb9fe566ce))


### Performance Improvements

* правка данных на месте, запас по частям и честный замер пустот ([a4402c3](https://github.com/epifanovmd/anchor-list/commit/a4402c3418db47cdef5fb08693b7114cb868f53e))

# [3.2.0](https://github.com/epifanovmd/anchor-list/compare/v3.1.0...v3.2.0) (2026-12-08)


### Bug Fixes

* **data:** у большой пачки замера ждут строки, ближайшие к прежним ([28867c4](https://github.com/epifanovmd/anchor-list/commit/28867c4237650b3873c92ef6bd0c00dd3cc5fc7c))
* **initial:** стартовая позиция не теряет замер контента — восстановление открывало список в начале ([89fff66](https://github.com/epifanovmd/anchor-list/commit/89fff6693ac84578a8ad36f0292db006f5692385))
* **layout:** строки встают на физические пиксели — щель фоном списка между соседями ([61d2a15](https://github.com/epifanovmd/anchor-list/commit/61d2a155369a6179e16525e1130e7f3176c924fb))


### Features

* **scroll:** дальний переход без пустого экрана — сначала строки цели, потом скролл ([0aabde5](https://github.com/epifanovmd/anchor-list/commit/0aabde59659f9c14097ab3c597c26fb5852fb959))
* **scroll:** снимок позиции помнит конец и передаётся в initialScroll как есть ([f488dbf](https://github.com/epifanovmd/anchor-list/commit/f488dbf8c9bd848f9d30423c2e9c1ca3d71bc9eb))

# [3.1.0](https://github.com/epifanovmd/anchor-list/compare/v3.0.0...v3.1.0) (2026-10-04)


### Bug Fixes

* **layout:** замеры применяются по живому смещению, когда скролл ушёл вперёд ([85656e8](https://github.com/epifanovmd/anchor-list/commit/85656e8580d0748782d1965f7acdeb87d942c2f1))
* **scroll:** событие скролла не откладывается из-за проходов начала кадра ([2bba0b9](https://github.com/epifanovmd/anchor-list/commit/2bba0b9a5ac7acd9b10b0eb33e547315c042ad6a))


### Features

* **layout:** на скачке дальше запаса вперёд — только видимое ([9dd670a](https://github.com/epifanovmd/anchor-list/commit/9dd670a4ad0d2d0c3c362ca6804d66403cd5c484))
* **scroll:** пропы ScrollView задаются прямо на списке ([5658fea](https://github.com/epifanovmd/anchor-list/commit/5658fea9b3f9d3ef6b56ebde021e1bb60f3ce59e))
* **scroll:** снап с выравниванием и точками, уточнёнными по замерам — snap ([14631ed](https://github.com/epifanovmd/anchor-list/commit/14631ed7afcc9635d43206d922ba31e18f176453))

# [3.0.0](https://github.com/epifanovmd/anchor-list/compare/v2.2.0...v3.0.0) (2026-10-02)


### Bug Fixes

* **edges:** onEndReached повторяется у кромки после смены данных или высоты контента ([768fa77](https://github.com/epifanovmd/anchor-list/commit/768fa77555b6f043e8127b7f92df908ff0dfd235))
* **edges:** короткий список просит следующую страницу без единого события скролла ([610e5d6](https://github.com/epifanovmd/anchor-list/commit/610e5d6c3f0c8580e78195339d7ceac1255e2eab))
* **edges:** кромка без обработчика больше не глушит подгрузку у другой ([efee463](https://github.com/epifanovmd/anchor-list/commit/efee463fa8d8fc3e78c714d69f67a249b1362dbd))
* **layout:** paddingTop в contentContainerStyle сдвигал диапазон, кромки и переход к строке ([3ec7b43](https://github.com/epifanovmd/anchor-list/commit/3ec7b43fe194ca8452a3b8c586eb4665df0e62a6))


### Features

* **layout:** заглушка пустого списка растягивается на свободное место — ListEmptyComponent ([84bce47](https://github.com/epifanovmd/anchor-list/commit/84bce474d0575adb1ffe95b8d8c04e14189d9a2e))
* **layout:** зазор между шапкой, строками и подвалом — headerGap и footerGap ([fa35bc9](https://github.com/epifanovmd/anchor-list/commit/fa35bc982f438315f29d2ec1749b4886f306c13e))
* **scroll:** pull-to-refresh собирается снаружи — bounces, scrollHandlers, renderScrollView ([58542da](https://github.com/epifanovmd/anchor-list/commit/58542dae815864eb047ae36c83a5bade537a8858))
* **scroll:** пропы showsScrollIndicator и keyboardShouldPersistTaps ([2983236](https://github.com/epifanovmd/anchor-list/commit/2983236e5d77e964277ef56734f738a8e84c71f2))
* **scroll:** сдвиг списка вместе с прилипшими копиями — contentTranslate ([79f574a](https://github.com/epifanovmd/anchor-list/commit/79f574a676b299c0b7c6d1d548a6c8b6ca330472))


### BREAKING CHANGES

* **layout:** у списка с gap и шапкой или подвалом между ними и
строками появился зазор, равный gap. Чтобы вернуть прежнюю раскладку,
передайте headerGap={0} и footerGap={0}.

# [2.2.0](https://github.com/epifanovmd/anchor-list/compare/v2.1.0...v2.2.0) (2026-09-20)


### Bug Fixes

* **example:** подсветка и затухание рисуются на пузыре, а не на слоте строки ([9456b2b](https://github.com/epifanovmd/anchor-list/commit/9456b2b501b6fd013ddc268e5178aa130df30c27))
* **sticky:** копия якоря в слое не отдавала хукам геометрию строки ([99f0e22](https://github.com/epifanovmd/anchor-list/commit/99f0e22d88a89411f5d54ad60c02d185354fa827))


### Features

* **layout:** зазор между строками на уровне списка — gap и getItemGap ([dc3ca6f](https://github.com/epifanovmd/anchor-list/commit/dc3ca6f03b14af5ac1fc03f30fa12573c8eddd97))
* **rendering:** кэш измерений sizeCache, переживающий размонтирование ([7895abf](https://github.com/epifanovmd/anchor-list/commit/7895abfc86738de90c2f9bafa5eb86dfc6a44f3c))
* **scroll:** подсветка строки после перехода к ней ([de133c0](https://github.com/epifanovmd/anchor-list/commit/de133c0269bf05f1070ed7094b4e8236fe801fce))
* **scroll:** стартовая позиция по ключу и снимок позиции getScrollAnchor ([af48d7c](https://github.com/epifanovmd/anchor-list/commit/af48d7cb909ed68b684bb1a857b6c4f5bf45afc8))
* **viewability:** видимость строки как shared value на UI-потоке ([e56b2bc](https://github.com/epifanovmd/anchor-list/commit/e56b2bc311528847c2528a0c6b68ab4e87309e4b))

# [2.1.0](https://github.com/epifanovmd/anchor-list/compare/v2.0.0...v2.1.0) (2026-09-10)


### Bug Fixes

* **deps:** lock-файл обновлён под новые peer-диапазоны ([96bcf2e](https://github.com/epifanovmd/anchor-list/commit/96bcf2e552342f82d366e4b5dd85b288143687d4))
* **deps:** react и react-native ограничены версиями с новой архитектурой ([3d3c231](https://github.com/epifanovmd/anchor-list/commit/3d3c231ca7444592e2e93582df20ba2a69e4caec))
* **sticky:** прилипшая копия не получала размер поперёк оси ([8d7a70b](https://github.com/epifanovmd/anchor-list/commit/8d7a70bb4ec8d93cbaacb145cec361a3f04e68dd))
* горизонтальные строки не получали высоту вьюпорта ([2b3ff1e](https://github.com/epifanovmd/anchor-list/commit/2b3ff1e52804024e665a9a032709013dfa19b76b))


### Features

* горизонтальная ось списка (`horizontal`) ([5f0a360](https://github.com/epifanovmd/anchor-list/commit/5f0a360c023eb4876810e0d990d503b937c02d7c))

# [2.0.0](https://github.com/epifanovmd/anchor-list/compare/v1.0.1...v2.0.0) (2026-08-30)


### Bug Fixes

* **layout:** диагностика раскладки перестала топить сама себя ([ad83432](https://github.com/epifanovmd/anchor-list/commit/ad83432fe4c41ac6e2fad1cfb24f27bbe3c5a6db))
* **list:** snapToOffsets пересчитываются после уточнения размеров ([6932c6d](https://github.com/epifanovmd/anchor-list/commit/6932c6d15afeaadd58a5679adaf84b8dfa8dda41))
* **metrics:** новая строка берёт среднее типа сразу после первых замеров ([84a22f9](https://github.com/epifanovmd/anchor-list/commit/84a22f9140e18f26fbe5a6cf0088a6f0c094fc02))
* **model:** атомарная публикация связанных сигналов ([075c8e4](https://github.com/epifanovmd/anchor-list/commit/075c8e46feb5a1c2da23be2d33b3a179b21e91bc))
* **mvcp:** жест против компенсации перестал считаться эхом сдвига ([a28a7b8](https://github.com/epifanovmd/anchor-list/commit/a28a7b874b80031197d68c80c6c38d78f21f40a8))
* **scroll:** доводка стартовой позиции ждёт, пока список действительно доедет ([2092c34](https://github.com/epifanovmd/anchor-list/commit/2092c34760e3c0a720150d55849a066941909039))
* **scroll:** запас распорки не остаётся в контенте, пока отступ стоит ([c1513ff](https://github.com/epifanovmd/anchor-list/commit/c1513ff11583ffda0312883803ee7156615c6308))
* **scroll:** нативная компенсация не вмешивается в доводку стартовой позиции ([d26b656](https://github.com/epifanovmd/anchor-list/commit/d26b656f9b7096b32f8736ae158350a247b8abbd))
* **scroll:** нижний отступ перестал уводить первую строку за кромку при открытии ([4137869](https://github.com/epifanovmd/anchor-list/commit/41378696c3d1af5fb1b2e647a20e5b8bcfa948d8))
* **scroll:** нижний отступ считал дельту от нуля и уводил первую строку за кромку ([6c84d07](https://github.com/epifanovmd/anchor-list/commit/6c84d0781525a360899981e2da191a37756bed5b))
* **scroll:** программный переезд держится до своего события и доводит конец ([ebad00b](https://github.com/epifanovmd/anchor-list/commit/ebad00b914e63688ccb78f27ac5e2d273f542999))
* **scroll:** рывком перестало считаться обычное событие после мелкого ([12357ab](https://github.com/epifanovmd/anchor-list/commit/12357abd8967ee3ea24ce9d7db099dd7b8124815))
* **scroll:** список открывается на нужной позиции и не дрожит от замеров на ходу ([955912e](https://github.com/epifanovmd/anchor-list/commit/955912eecc643e7611e648684720ac7391b43bdb))
* **scroll:** стартовая позиция просится целыми точками ([db6585f](https://github.com/epifanovmd/anchor-list/commit/db6585fc9cfdfd28a2f9e61230da15a4b2a6d4e5))


### Features

* **debug:** восемь каналов диагностики вместо трёх разрозненных ([53fc5d5](https://github.com/epifanovmd/anchor-list/commit/53fc5d56f064c567baee75a1cf26c2faf9512a8c))
* **debug:** диагностика стартовой позиции и дрожания при прокрутке ([cbfa0f8](https://github.com/epifanovmd/anchor-list/commit/cbfa0f8a83a56af565794b34fcd1267a80f1b700))
* **mvcp:** в диагностике видно, почему опорой стала не та строка ([20e8227](https://github.com/epifanovmd/anchor-list/commit/20e822715ba8bde7d97aaf6c9ebe5814c8467836))
* **perf:** в отчёте видно медиану и p95 кадров, а метрики подписаны ([52d52dd](https://github.com/epifanovmd/anchor-list/commit/52d52dd9ce9d961dea91eda52643e71154a3956a))


### BREAKING CHANGES

* **debug:** `setStickyDebug`, `setInitialScrollDebug`, `setScrollDebug` и
объектные формы `anchorListStickyDebug` / `anchorListInitialScrollDebug` /
`anchorListScrollDebug` заменены на `setAnchorListDebug` и `anchorListDebug`.
Соответствие прежних разделов новым каналам — в docs/debugging.md.

## [1.0.1](https://github.com/epifanovmd/anchor-list/compare/v1.0.0...v1.0.1) (2026-08-29)


### Bug Fixes

* **scroll:** мгновенная смена нижнего отступа оставляла пустоту в конце контента ([1c276ba](https://github.com/epifanovmd/anchor-list/commit/1c276ba4d6c857431b2e8daccf91fa7a16efcfd1))

# [1.0.0](https://github.com/epifanovmd/anchor-list/compare/v0.3.0...v1.0.0) (2026-08-29)


### Bug Fixes

* **layout:** alignItemsAtEnd не прижимал короткий контент к низу ([ac79e97](https://github.com/epifanovmd/anchor-list/commit/ac79e970df0b2d3b96e0439ee9a0a02282d0a0cb))


### Features

* **scroll:** нижний отступ списка задаётся одним значением ([7654473](https://github.com/epifanovmd/anchor-list/commit/76544731585e92a67c77d5a359881292f84a1918))


### BREAKING CHANGES

* **scroll:** `insetEnd` теперь отдаёт списку и само место — распорку в конце
контента ставит он сам. Свою распорку из `ListFooterComponent` нужно убрать,
иначе отступ снизу будет двойным. Ручной подъём смещения под клавиатуру больше
не нужен: `refScrollView`, `onLayout`, `onContentSizeChange` и оба
`onScroll*Drag` для этого подключать не надо.
* **scroll:** `alignItemsAtEndPadding` убран из состояния списка — и из
сигналов, и из `sharedValues`. Выравнивание короткого контента стало трансформом
слоя контейнеров: в высоту контента оно не входит, и короткий список больше не
прокручивается на её величину.

# [0.3.0](https://github.com/epifanovmd/anchor-list/compare/v0.2.0...v0.3.0) (2026-08-28)


### Features

* **perf:** в замере видно проходы без запаса и второй проход компенсации ([ea248fb](https://github.com/epifanovmd/anchor-list/commit/ea248fb3317303ce189b101273fc28a56b651b1f))
* ключ элемента приходит в renderItem полем itemKey ([a9556a7](https://github.com/epifanovmd/anchor-list/commit/a9556a7fa07194b7105e7dca3354687fd57ea7af))
* состояние ячейки, не достающееся соседней строке при переработке ([95e7699](https://github.com/epifanovmd/anchor-list/commit/95e769932d7eeeea27fe43981a1d8bd4d8cde2e9))


### Performance Improvements

* **mvcp:** удержание позиции по размеру больше не работает на броске ([cb09668](https://github.com/epifanovmd/anchor-list/commit/cb0966808258b2f618d7534893fa3881ef509eaf))

# [0.2.0](https://github.com/epifanovmd/anchor-list/compare/v0.1.0...v0.2.0) (2026-08-28)


### Features

* покадровые расстояния до кромок и настраиваемый порог пересчёта ([377e948](https://github.com/epifanovmd/anchor-list/commit/377e94898ae1ee514d9944b236a628e2a713a31a))
