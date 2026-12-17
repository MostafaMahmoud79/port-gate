export type Lang = 'ar' | 'en';

// Every string the app shows, in both languages. A missing key falls back to the
// key itself, so a gap is visible on screen rather than silently blank.
export const dict: Record<string, { ar: string; en: string }> = {
  'app.name': { ar: 'ساحة', en: 'Saha' },
  'app.sub': { ar: 'إدارة ساحة الحاويات', en: 'Container yard operations' },
  'app.demoNote': { ar: 'نسخة تجريبية ببيانات محاكية', en: 'Demo build with seeded data' },


  // What the app says when a call fails, in its own words.
  'err.generic': { ar: 'حصلت مشكلة، جرّب تاني', en: 'Generic' },
  'err.invalid_credentials': { ar: 'الإيميل أو كلمة المرور غلط', en: 'Invalid credentials' },
  'err.forbidden': { ar: 'حسابك مش مسموح له بالإجراء ده', en: 'Forbidden' },
  'err.unauthenticated': { ar: 'لازم تسجل دخول الأول', en: 'Unauthenticated' },
  'err.rate_limited': { ar: 'طلبات كتير في وقت قصير، استنى شوية', en: 'Rate limited' },
  'err.not_found': { ar: 'مفيش حاجة بالرقم ده', en: 'Not found' },
  'err.warehouse_full': { ar: 'المخزن مفيهوش مساحة للحجم ده', en: 'Warehouse full' },
  'err.item_not_found': { ar: 'البضاعة دي مش موجودة في المخزن', en: 'Item not found' },
  'err.container_gone': { ar: 'الحاوية دي خرجت من الساحة خلاص', en: 'Container gone' },
  'err.already_out': { ar: 'الحاوية خرجت قبل كده', en: 'Already out' },
  'err.staff_required': { ar: 'اختار الشخص اللي عمل الحركة', en: 'Staff required' },
  'err.released_to_required': { ar: 'اكتب مين استلم الحاوية', en: 'Released to required' },
  'err.condition_required': { ar: 'سجّل حالة الحاوية', en: 'Condition required' },
  'err.damage_note_required': { ar: 'اوصف الضرر', en: 'Damage note required' },
  'err.vessel_required': { ar: 'اختار المركب الأول', en: 'Vessel required' },
  'err.nothing_to_import': { ar: 'مفيش صفوف سليمة في الملف', en: 'Nothing to import' },
  'err.invalid_move': { ar: 'راجع المستند والكمية والحجم', en: 'Invalid move' },
  'err.invalid_tariff': { ar: 'راجع أرقام التعريفة', en: 'Invalid tariff' },
  'err.invalid_person': { ar: 'راجع بيانات الشخص', en: 'Invalid person' },
  'err.invalid_warehouse': { ar: 'راجع اسم المخزن والمساحة والسعة', en: 'Invalid warehouse' },
  'err.invalid_status': { ar: 'حالة غير معروفة', en: 'Invalid status' },
  'err.invalid_kind': { ar: 'اختار نوع الخدمة', en: 'Invalid kind' },
  'err.invalid_price': { ar: 'اكتب سعر الخدمة', en: 'Invalid price' },
  'err.missing_fields': { ar: 'في بيانات ناقصة', en: 'Missing fields' },
  'err.invalid_eta': { ar: 'ميعاد الوصول مش صحيح', en: 'Invalid eta' },
  'err.upload_failed': { ar: 'الصورة ما اترفعتش، جرّب صورة أصغر', en: 'Upload failed' },
  'err.no_files': { ar: 'مفيش ملفات في الطلب', en: 'No files' },
  'err.too_many_files': { ar: 'عدد الملفات أكبر من المسموح', en: 'Too many files' },
  'err.unsupported_content': { ar: 'الملف مش صورة مدعومة', en: 'Unsupported content' },
  'err.payload_too_large': { ar: 'الطلب أكبر من المسموح', en: 'Payload too large' },
  'err.invalid_profile': { ar: 'راجع الاسم واللغة', en: 'Invalid profile' },
  'err.invalid_password': { ar: 'كلمة المرور الجديدة لازم ٨ حروف على الأقل', en: 'Invalid password' },
  'err.wrong_password': { ar: 'كلمة المرور الحالية غلط', en: 'Wrong password' },
  'err.no_headers': { ar: 'الملف مفيهوش صف عناوين', en: 'No headers' },
  'err.unknown_endpoint': { ar: 'الطلب ده مش موجود', en: 'Unknown endpoint' },
  'err.server_error': { ar: 'حصلت مشكلة عندنا، جرّب بعد شوية', en: 'Server error' },
  'err.invalid_json': { ar: 'البيانات المرسلة مش مظبوطة', en: 'Invalid json' },

  'common.save': { ar: 'حفظ', en: 'Save' },
  'common.saved': { ar: 'اتحفظ', en: 'Saved' },
  'common.cancel': { ar: 'إلغاء', en: 'Cancel' },
  'common.close': { ar: 'إغلاق', en: 'Close' },
  'common.dismiss': { ar: 'تمام', en: 'Dismiss' },
  'common.retry': { ar: 'جرّب تاني', en: 'Retry' },
  'common.error': { ar: 'حصلت مشكلة في التحميل', en: 'Could not load this' },
  'common.refresh': { ar: 'تحديث', en: 'Refresh' },
  'common.search': { ar: 'ابحث', en: 'Search' },
  'common.all': { ar: 'الكل', en: 'All' },
  'common.none': { ar: 'مفيش', en: 'None' },
  'common.copy': { ar: 'انسخ', en: 'Copy' },
  'common.copied': { ar: 'اتنسخ', en: 'Copied' },
  'common.print': { ar: 'اطبع', en: 'Print' },
  'common.export': { ar: 'تصدير إكسل', en: 'Export Excel' },
  'common.add': { ar: 'إضافة', en: 'Add' },
  'common.total': { ar: 'الإجمالي', en: 'Total' },
  'common.actions': { ar: 'إجراء', en: 'Action' },
  'common.status': { ar: 'الحالة', en: 'Status' },
  'common.amount': { ar: 'المبلغ', en: 'Amount' },
  'common.days': { ar: 'يوم', en: 'days' },
  'common.day': { ar: 'يوم', en: 'day' },
  'common.optional': { ar: 'اختياري', en: 'optional' },
  'common.empty': { ar: 'مفيش حاجة هنا', en: 'Nothing here yet' },
  'common.failed': { ar: 'ما نجحتش، راجع البيانات', en: 'That did not work, check the values' },
  'common.saving': { ar: 'بيتحفظ…', en: 'Saving…' },
  'common.of': { ar: 'من', en: 'of' },
  'common.back': { ar: 'رجوع', en: 'Back' },
  'common.open': { ar: 'افتح', en: 'Open' },
  'common.now': { ar: 'دلوقتي', en: 'now' },
  'common.nothing': { ar: '—', en: '—' },

  'pager.prev': { ar: 'السابق', en: 'Previous' },
  'pager.next': { ar: 'التالي', en: 'Next' },
  'pager.label': { ar: 'صفحات', en: 'Pages' },
  'pager.info': { ar: 'صفحة {page} من {pages} · {total} صف', en: 'Page {page} of {pages} · {total} rows' },

  'pwa.offline': { ar: 'مفيش نت — بتشوف آخر بيانات محفوظة', en: 'Offline — showing the last saved data' },
  'pwa.install': { ar: 'ثبّت التطبيق', en: 'Install the app' },
  'pwa.installInline': { ar: 'تقدر تثبته من قائمة المتصفح', en: 'Install it from the browser menu' },
  'pwa.update': { ar: 'فيه نسخة جديدة من التطبيق', en: 'A new version is ready' },
  'pwa.reload': { ar: 'حدّث', en: 'Reload' },
  'demo.firstRun': { ar: 'دي نسخة تجريبية ببيانات ساحة محاكية — كل الأرقام محسوبة من السجلات، وتقدر تصفّرها من الإعدادات.', en: 'This is a demo with a seeded yard — every figure is computed from the records, and you can reset it from settings.' },



  'wh.title': { ar: 'المخازن', en: 'Warehouses' },
  'wh.sub': { ar: 'كل مخزن ومساحته وسعته والمسؤول عنه، واللي جواه دلوقتي وحركته', en: 'Every warehouse, its area and capacity, who answers for it, what is inside now, and every movement' },
  'wh.add': { ar: 'ضيف مخزن', en: 'Add a warehouse' },
  'wh.count': { ar: 'عدد المخازن', en: 'Warehouses' },
  'wh.used': { ar: 'مستخدم', en: 'Used' },
  'wh.free': { ar: 'فاضي', en: 'Free' },
  'wh.capacity': { ar: 'السعة', en: 'Capacity' },
  'wh.manager': { ar: 'المسؤول', en: 'Responsible' },
  'wh.goods': { ar: 'بضاعة', en: 'Goods' },
  'wh.zone': { ar: 'الموقع', en: 'Location' },
  'wh.area': { ar: 'المساحة (م²)', en: 'Area (m²)' },
  'wh.contents': { ar: 'اللي جوه المخزن', en: 'Inside right now' },
  'wh.contentsSub': { ar: 'كل بضاعة بكميتها وحجمها والعميل اللي بتخصه', en: 'Each lot with its quantity, its volume and the customer it belongs to' },
  'wh.history': { ar: 'حركة المخزن', en: 'Warehouse history' },
  'wh.historySub': { ar: 'كل دخول وخروج بمستنده واللي عمله', en: 'Every load in and out, with its document and the person who did it' },
  'wh.moveIn': { ar: 'دخول بضاعة', en: 'Load in' },
  'wh.moveOut': { ar: 'خروج بضاعة', en: 'Load out' },
  'wh.doc': { ar: 'رقم المستند', en: 'Document no.' },
  'wh.qty': { ar: 'الكمية', en: 'Quantity' },
  'wh.volume': { ar: 'الحجم (م³)', en: 'Volume (m³)' },
  'wh.inAt': { ar: 'دخلت', en: 'Since' },
  'wh.occupancy': { ar: 'نسبة الإشغال', en: 'Occupancy' },
  'wh.notFound': { ar: 'المخزن مش موجود', en: 'Warehouse not found' },

  'map.title': { ar: 'خريطة الساحة', en: 'Yard map' },
  'map.sub': { ar: 'البحر والرصيف والمراكب الراسية، والأرصفة، واللنشات اللي بتتحرك، والبلوكات — كله من نفس السجلات', en: 'The sea, the quay and the ships lying at it, the lanes with the trucks moving, and the blocks — all from the same records' },
  'map.scene': { ar: 'الساحة من فوق', en: 'The yard from above' },
  'map.hint': { ar: 'اسحب بإيدك تحرك الخريطة، وقرّب بإصبعين. دوس على مركب أو بلوك أو حاوية تفتح سجلها', en: 'Drag to move the map, pinch to zoom. Tap a ship, a block or a box to open its record' },
  'map.zoom': { ar: 'تكبير', en: 'Zoom' },
  'map.zoomIn': { ar: 'كبّر', en: 'Zoom in' },
  'map.zoomOut': { ar: 'صغّر', en: 'Zoom out' },
  'map.reset': { ar: 'الأصل', en: 'Reset' },
  'map.freeBerth': { ar: 'رصيف فاضي', en: 'Free berth' },
  'map.picked': { ar: '{n} مركب على الأرصفة', en: '{n} ships alongside' },
  'map.scene3d': { ar: 'الساحة بالمجسم', en: 'The yard in 3D' },
  'map.webglOff': { ar: 'جهازك مش بيشغل الرسم ثلاثي الأبعاد — بنعرض الخريطة المرسومة', en: 'This device cannot run the 3D view, so the drawn map is shown' },
  'map.mode3d': { ar: 'مجسم', en: '3D' },
  'map.mode2d': { ar: 'مرسومة', en: 'Drawn' },
  'map.drag3d': { ar: 'لف بإيدك، وقرّب بإصبعين. دوس على مركب أو بلوك تفتح سجله', en: 'Drag to orbit, pinch to zoom. Tap a ship or a block to open its record' },
  'map.fps': { ar: 'الرسم شغال على {n} إطار في الثانية', en: 'Drawing at {n} frames per second' },
  'map.legend': { ar: 'دليل الرموز', en: 'Legend' },
  'map.legendShip': { ar: 'مركب راسية', en: 'Ship alongside' },
  'map.legend40': { ar: 'حاوية ٤٠', en: '40ft box' },
  'map.legend20': { ar: 'حاوية ٢٠', en: '20ft box' },
  'map.legendTruck': { ar: 'شاسيه بيتحرك', en: 'Truck moving' },

  'nav.dashboard': { ar: 'اللوحة', en: 'Dashboard' },
  'nav.containers': { ar: 'الحاويات', en: 'Containers' },
  'nav.map': { ar: 'الخريطة', en: 'Map' },
  'nav.yard': { ar: 'الساحة', en: 'Yard' },
  'nav.gate': { ar: 'البوابة', en: 'Gate' },
  'nav.vessels': { ar: 'المراكب', en: 'Vessels' },
  'nav.warehouses': { ar: 'المخازن', en: 'Warehouses' },
  'nav.people': { ar: 'الأفراد', en: 'People' },
  'nav.reports': { ar: 'التقارير', en: 'Reports' },
  'nav.import': { ar: 'استيراد البيان', en: 'Import manifest' },
  'nav.audit': { ar: 'سجل الحركة', en: 'Audit trail' },
  'nav.profile': { ar: 'الحساب', en: 'Account' },
  'nav.tariff': { ar: 'التعريفة', en: 'Tariff' },
  'nav.more': { ar: 'المزيد', en: 'More' },
  'nav.menu': { ar: 'القائمة', en: 'Menu' },
  'nav.settings': { ar: 'الإعدادات', en: 'Settings' },
  'nav.logout': { ar: 'خروج', en: 'Sign out' },
  'nav.quick': { ar: 'أقسام الساحة', en: 'Yard sections' },
  'nav.group.primary': { ar: 'الأقسام', en: 'Sections' },
  'nav.group.other': { ar: 'أقسام تانية', en: 'More sections' },
  'nav.openBrand': { ar: 'افتح قائمة {name}', en: 'Open the {name} menu' },
  'nav.hint.dashboard': { ar: 'أرقام الساحة النهاردة', en: 'Today in numbers' },
  'nav.hint.containers': { ar: 'ملف كل حاوية', en: 'Every box file' },
  'nav.hint.map': { ar: 'الساحة مرسومة', en: 'The yard, drawn' },
  'nav.hint.yard': { ar: 'البلوكات والأماكن', en: 'Blocks and slots' },
  'nav.hint.gate': { ar: 'خروج وإذن تسليم', en: 'Release and EIR' },
  'nav.hint.vessels': { ar: 'المراكب وبياناتها', en: 'Vessel calls and manifests' },
  'nav.hint.warehouses': { ar: 'البضاعة والسعة والحركة', en: 'Goods, capacity and movement' },
  'nav.hint.people': { ar: 'الوظائف والإنتاجية', en: 'Positions and output' },
  'nav.hint.reports': { ar: 'راكد ومتأخر وإشغال', en: 'Idle, overdue, occupancy' },
  'nav.hint.import': { ar: 'بيان من إكسل', en: 'Manifest from Excel' },
  'nav.hint.audit': { ar: 'مين عمل ايه وامتى', en: 'Who did what, when' },
  'nav.hint.profile': { ar: 'بياناتك واللغة', en: 'Your details and language' },
  'nav.hint.settings': { ar: 'التعريفة والحساب', en: 'Tariff and account' },
  'nav.hint.tariff': { ar: 'أسعار التخزين', en: 'Storage rates' },
  'nav.tab.containers': { ar: 'حاويات', en: 'Boxes' },

  'role.manager': { ar: 'مدير التشغيل', en: 'Operations manager' },
  'role.supervisor': { ar: 'مشرف الوردية', en: 'Shift supervisor' },
  'role.clerk': { ar: 'موظف البوابة', en: 'Gate clerk' },
  'role.accountant': { ar: 'محاسب', en: 'Accountant' },

  'status.on_quay': { ar: 'على الرصيف', en: 'On quay' },
  'status.in_yard': { ar: 'في الساحة', en: 'In yard' },
  'status.pending': { ar: 'مستنية إفراج', en: 'Awaiting release' },
  'status.delivered': { ar: 'اتسلمت', en: 'Delivered' },

  'move.discharge': { ar: 'تفريغ', en: 'Discharge' },
  'move.gate_in': { ar: 'دخول', en: 'Gate in' },
  'move.yard_move': { ar: 'حركة ساحة', en: 'Yard move' },
  'move.gate_out': { ar: 'خروج', en: 'Gate out' },

  'pay.day': { ar: 'باليوم', en: 'Per day' },
  'pay.move': { ar: 'بالحركة', en: 'Per move' },
  'pay.salary': { ar: 'راتب', en: 'Salary' },
  'shift.morning': { ar: 'صباحية', en: 'Morning' },
  'shift.evening': { ar: 'مسائية', en: 'Evening' },
  'shift.night': { ar: 'ليلية', en: 'Night' },
  'group.vessel': { ar: 'على المركب', en: 'On the vessel' },
  'group.yard': { ar: 'جوه الساحة', en: 'Inside the yard' },
  'group.office': { ar: 'مكتب', en: 'Office' },
  'service.pilotage': { ar: 'إرشاد', en: 'Pilotage' },
  'service.towage': { ar: 'قطر', en: 'Towage' },
  'service.mooring': { ar: 'رباط', en: 'Mooring' },
  'service.lashing': { ar: 'تربيط', en: 'Lashing' },
  'service.other': { ar: 'خدمة أخرى', en: 'Other' },
  'vessel.expected': { ar: 'متوقعة', en: 'Expected' },
  'vessel.alongside': { ar: 'على الرصيف', en: 'Alongside' },
  'vessel.working': { ar: 'شغالة', en: 'Working' },
  'vessel.completed': { ar: 'خلصت', en: 'Completed' },


  // The twenty positions on a yard, by the name the trade uses.
  'position.shipping_agent': { ar: 'الوكيل الملاحي', en: 'Shipping Agent' },
  'position.harbour_pilot': { ar: 'المرشد', en: 'Harbour Pilot' },
  'position.tug_master': { ar: 'قبطان القاطرة', en: 'Tug Master' },
  'position.mooring_gang': { ar: 'عمال الرباط', en: 'Mooring Gang' },
  'position.berth_planner': { ar: 'مخطط الأرصدة', en: 'Berth Planner' },
  'position.quay_crane': { ar: 'مشغل ونش الرصيف', en: 'Quay Crane Operator' },
  'position.stevedore': { ar: 'مشرف التفريغ', en: 'Stevedore Supervisor' },
  'position.lashing': { ar: 'عمال التربيط', en: 'Lashing Gang' },
  'position.yard_planner': { ar: 'مخطط الساحة', en: 'Yard Planner' },
  'position.tally_clerk': { ar: 'التالي', en: 'Tally Clerk' },
  'position.reach_stacker': { ar: 'مشغل الرافعة', en: 'Reach Stacker Operator' },
  'position.terminal_tractor': { ar: 'سائق الشاسيه', en: 'Terminal Tractor Driver' },
  'position.gate_clerk': { ar: 'موظف البوابة', en: 'Gate Clerk' },
  'position.weighbridge': { ar: 'الوزّان', en: 'Weighbridge Operator' },
  'position.reefer_tech': { ar: 'فني المبردة', en: 'Reefer Technician' },
  'position.mr_tech': { ar: 'فني الصيانة والإصلاح', en: 'M&R Technician' },
  'position.security': { ar: 'الأمن', en: 'Security Officer' },
  'position.shift_supervisor': { ar: 'مشرف الوردية', en: 'Shift Supervisor' },
  'position.operations_manager': { ar: 'مدير التشغيل', en: 'Operations Manager' },
  'position.customs_broker': { ar: 'المخلص الجمركي', en: 'Customs Broker' },

  'login.title': { ar: 'ادخل على الساحة', en: 'Sign in to the yard' },
  'login.sub': { ar: 'حسابك بيحدد اللي تقدر تعمله: البوابة بتسجل، المشرف بيعتمد، المحاسب بيشوف الفلوس.', en: 'Your account decides what you can do: the gate records, the supervisor approves, the accountant reads the money.' },
  'login.email': { ar: 'الإيميل', en: 'Email' },
  'login.password': { ar: 'كلمة المرور', en: 'Password' },
  'login.submit': { ar: 'دخول', en: 'Sign in' },
  'login.failed': { ar: 'الإيميل أو كلمة المرور غلط', en: 'Email or password is wrong' },
  'login.accounts': { ar: 'حسابات التجربة', en: 'Demo accounts' },
  'login.show': { ar: 'اعرض', en: 'Show' },
  'login.hide': { ar: 'اخفي', en: 'Hide' },

  'dash.title': { ar: 'لوحة الساحة', en: 'Yard dashboard' },
  'dash.sub': { ar: 'كل رقم هنا محسوب من ملفات الحاويات والحركات والتعريفة', en: 'Every figure here is computed from the box files, the moves and the tariff' },
  'dash.inYard': { ar: 'حاويات في الساحة', en: 'Containers in the yard' },
  'dash.pastFree': { ar: 'عدّت أيامها المجانية', en: 'Past their free days' },
  'dash.monthRevenue': { ar: 'إيراد الشهر', en: 'Revenue this month' },
  'dash.todayMoves': { ar: 'حركات النهاردة', en: "Today's moves" },
  'dash.onQuay': { ar: 'على الرصيف', en: 'On the quay' },
  'dash.delivered': { ar: 'اتسلمت', en: 'Delivered' },
  'dash.accruing': { ar: 'بيتحسب النهاردة', en: 'Accruing today' },
  'dash.trend': { ar: 'آخر ١٤ يوم', en: 'Last 14 days' },
  'dash.trendSub': { ar: 'حركات الحاويات والفلوس اللي بتتحسب كل يوم', en: 'Container moves and the money each day adds' },
  'dash.moves': { ar: 'حركات', en: 'Moves' },
  'dash.revenue': { ar: 'إيراد', en: 'Revenue' },
  'dash.expiring': { ar: 'حاويات أيامها المجانية بتخلص', en: 'Boxes whose free days are ending' },
  'dash.expiringHint': { ar: 'قبل ما العميل يتفاجئ بالفاتورة', en: 'Before the customer is surprised by the invoice' },
  'dash.occupancy': { ar: 'إشغال البلوكات', en: 'Block occupancy' },
  'dash.occupancyHint': { ar: '{used} من {capacity} TEU مستخدمة', en: '{used} of {capacity} TEU used' },
  'dash.topCustomers': { ar: 'أكبر العملاء مستحقًا', en: 'Customers owing the most' },
  'dash.byPosition': { ar: 'شغل النهاردة بالوظيفة', en: "Today's work by position" },
  'dash.vessels': { ar: 'المراكب', en: 'Vessels' },
  'dash.alongside': { ar: 'على الأرصفة', en: 'Alongside' },
  'dash.expected': { ar: 'متوقعة', en: 'Expected' },
  'dash.average': { ar: 'متوسط الحاوية', en: 'Average per box' },

  'containers.title': { ar: 'الحاويات', en: 'Containers' },
  'containers.search': { ar: 'رقم الحاوية أو العميل أو المكان', en: 'Box number, customer or slot' },
  'containers.count': { ar: '{n} حاوية', en: '{n} containers' },
  'containers.empty': { ar: 'مفيش حاويات بالفلتر ده', en: 'No containers match this filter' },
  'containers.number': { ar: 'الحاوية', en: 'Container' },
  'containers.size': { ar: 'المقاس', en: 'Size' },
  'containers.line': { ar: 'الخط', en: 'Line' },
  'containers.customer': { ar: 'العميل', en: 'Customer' },
  'containers.position': { ar: 'المكان', en: 'Slot' },
  'containers.days': { ar: 'أيام', en: 'Days' },
  'containers.amount': { ar: 'المستحق', en: 'Due' },
  'containers.vessel': { ar: 'المركب', en: 'Vessel' },
  'containers.left': { ar: 'باقي {n} يوم', en: '{n} days left' },
  'containers.over': { ar: 'متأخرة {n} يوم', en: '{n} days over' },
  'containers.dg': { ar: 'خطرة', en: 'DG' },
  'containers.oog': { ar: 'خارج المقاس', en: 'OOG' },
  'containers.damaged': { ar: 'متضررة', en: 'Damaged' },

  'box.title': { ar: 'ملف الحاوية', en: 'Container file' },
  'box.identity': { ar: 'بيانات الحاوية', en: 'Container details' },
  'box.iso': { ar: 'النوع', en: 'ISO type' },
  'box.bl': { ar: 'رقم البوليصة', en: 'Bill of lading' },
  'box.acid': { ar: 'ACID', en: 'ACID' },
  'box.seal': { ar: 'الرصاص', en: 'Seal' },
  'box.weight': { ar: 'الوزن', en: 'Gross weight' },
  'box.discharged': { ar: 'نزلت المركب', en: 'Discharged' },
  'box.gateOut': { ar: 'خرجت البوابة', en: 'Gate out' },
  'box.clock': { ar: 'ساعة التخزين', en: 'Storage clock' },
  'box.clockSub': { ar: 'من التفريغ لحد الإفراج، بالأيام المجانية والتعريفة', en: 'From discharge to release, with the free days and the tariff' },
  'box.freeDays': { ar: 'أيام مجانية', en: 'Free days' },
  'box.billable': { ar: 'أيام بفلوس', en: 'Billable days' },
  'box.rate': { ar: 'سعر اليوم', en: 'Daily rate' },
  'box.due': { ar: 'المستحق', en: 'Due' },
  'box.running': { ar: 'الساعة شغالة', en: 'The clock is running' },
  'box.stopped': { ar: 'الساعة وقفت', en: 'The clock stopped' },
  'box.invoice': { ar: 'الفاتورة', en: 'Invoice' },
  'box.invoiceSub': { ar: 'يوم بيوم، عشان العميل يشوف فلوسه جت ازاي', en: 'Day by day, so the customer sees how the money was reached' },
  'box.moves': { ar: 'حركات الحاوية', en: 'Container moves' },
  'box.movesSub': { ar: 'كل حركة مربوطة باسم اللي عملها', en: 'Every move carries the name of the person who made it' },
  'box.photos': { ar: 'صور الحاوية', en: 'Container photos' },
  'box.photosSub': { ar: 'صورة الحاوية والضرر وقت الاستلام', en: 'The box and any damage, photographed on receipt' },
  'box.addPhoto': { ar: 'ضيف صورة', en: 'Add photos' },
  'box.photoLimit': { ar: 'أقصى ٦ صور، وأقل من ٩٠٠ كيلو للصورة', en: 'Up to 6 photos, under 900 KB each' },
  'box.move': { ar: 'غيّر المكان', en: 'Move in yard' },
  'box.release': { ar: 'تسليم من البوابة', en: 'Release at the gate' },
  'box.qr': { ar: 'كود الحاوية', en: 'Container QR' },
  'box.qrSub': { ar: 'يتقرأ منه حالتها ومكانها من غير دخول', en: 'A scan shows its state and slot without signing in' },
  'box.damage': { ar: 'الضرر', en: 'Damage' },
  'box.condition': { ar: 'الحالة', en: 'Condition' },
  'box.good': { ar: 'سليمة', en: 'Sound' },
  'box.damaged': { ar: 'متضررة', en: 'Damaged' },
  'box.releasedTo': { ar: 'اتسلمت لـ', en: 'Released to' },
  'box.block': { ar: 'بلوك', en: 'Block' },
  'box.row': { ar: 'صف', en: 'Row' },
  'box.tier': { ar: 'دور', en: 'Tier' },
  'box.notPlaced': { ar: 'لسه ما اترصتش', en: 'Not placed yet' },
  'box.daysInYard': { ar: 'قعدت {n} يوم', en: 'In the yard {n} days' },
  'box.pickStaff': { ar: 'مين اللي عمل الحركة', en: 'Who made the move' },
  'box.note': { ar: 'ملاحظة', en: 'Note' },
  'box.moved': { ar: 'المكان اتغير', en: 'Slot changed' },
  'box.notFound': { ar: 'الحاوية مش موجودة', en: 'Container not found' },

  'gate.title': { ar: 'البوابة', en: 'Gate' },
  'gate.sub': { ar: 'خروج الحاوية: مين استلم، حالة الحاوية، وإذن التسليم', en: 'Container out: who takes it, its condition, and the delivery note' },
  'gate.pick': { ar: 'اختار الحاوية', en: 'Pick the container' },
  'gate.receivedBy': { ar: 'اللي سلّمها', en: 'Released by' },
  'gate.releasedTo': { ar: 'اللي استلمها', en: 'Released to' },
  'gate.condition': { ar: 'حالة الحاوية عند الخروج', en: 'Condition at the gate' },
  'gate.damageNote': { ar: 'وصف الضرر', en: 'Describe the damage' },
  'gate.signature': { ar: 'اسم الموقّع', en: 'Signature name' },
  'gate.submit': { ar: 'سجّل الخروج واطلع الإذن', en: 'Record the exit and issue the note' },
  'gate.done': { ar: 'الحاوية خرجت', en: 'The container left the yard' },
  'gate.dueAtGate': { ar: 'المستحق عند الخروج', en: 'Due at the gate' },
  'gate.eir': { ar: 'إذن التسليم', en: 'Delivery note (EIR)' },
  'gate.step1': { ar: 'الحاوية', en: 'Container' },
  'gate.step2': { ar: 'الأشخاص', en: 'People' },
  'gate.step3': { ar: 'الحالة والتوقيع', en: 'Condition and signature' },
  'gate.pickHint': { ar: 'اكتب رقم الحاوية أو اختار من اللي في الساحة', en: 'Type a box number or pick one in the yard' },
  'gate.print': { ar: 'اطبع الإذن', en: 'Print the note' },

  'vessels.title': { ar: 'المراكب', en: 'Vessels' },
  'vessels.sub': { ar: 'كل مركب وبيانها وخدماتها وفاتورتها', en: 'Every call, its manifest, its services and its invoice' },
  'vessels.empty': { ar: 'مفيش مراكب', en: 'No vessels' },
  'vessels.call': { ar: 'رقم الرحلة', en: 'Call' },
  'vessels.agent': { ar: 'الوكيل الملاحي', en: 'Agent' },
  'vessels.berth': { ar: 'الرصيف', en: 'Berth' },
  'vessels.eta': { ar: 'الوصول المتوقع', en: 'ETA' },
  'vessels.ata': { ar: 'وصلت', en: 'Arrived' },
  'vessels.atd': { ar: 'سابت', en: 'Departed' },
  'vessels.boxes': { ar: 'حاويات البيان', en: 'Manifest boxes' },
  'vessels.inYard': { ar: 'في الساحة', en: 'In the yard' },
  'vessels.services': { ar: 'خدمات المركب', en: 'Vessel services' },
  'vessels.servicesSub': { ar: 'إرشاد وقطر ورباط، وكل خدمة باسم اللي عملها', en: 'Pilotage, towage and mooring, each against the person who did it' },
  'vessels.invoice': { ar: 'فاتورة المركب', en: 'Vessel invoice' },
  'vessels.invoiceSub': { ar: 'منفصلة عن فاتورة الحاوية', en: 'Separate from the container invoice' },
  'vessels.register': { ar: 'سجّل مركب', en: 'Register a call' },
  'vessels.name': { ar: 'اسم المركب', en: 'Vessel name' },
  'vessels.voyage': { ar: 'الرحلة', en: 'Voyage' },
  'vessels.addService': { ar: 'ضيف خدمة', en: 'Add a service' },
  'vessels.serviceKind': { ar: 'الخدمة', en: 'Service' },
  'vessels.provider': { ar: 'اللي عملها', en: 'Provided by' },
  'vessels.qty': { ar: 'الكمية', en: 'Quantity' },
  'vessels.price': { ar: 'السعر', en: 'Unit price' },
  'vessels.manifest': { ar: 'بيان المركب', en: 'Manifest' },
  'vessels.import': { ar: 'استورد البيان', en: 'Import the manifest' },
  'vessels.setStatus': { ar: 'حدّث حالة المركب', en: 'Update the call' },
  'vessels.saved': { ar: 'المركب اتسجل', en: 'The call is registered' },
  'vessels.notFound': { ar: 'المركب مش موجود', en: 'Vessel not found' },

  'yard.title': { ar: 'الساحة', en: 'The yard' },
  'yard.sub': { ar: 'كل بلوك وصف ودور، والحاويات اللي واقفة فيه', en: 'Every block, row and tier, and the boxes standing in it' },
  'yard.block': { ar: 'بلوك {b}', en: 'Block {b}' },
  'yard.slot': { ar: 'مكان', en: 'Slot' },
  'yard.used': { ar: 'مستخدم', en: 'Used' },
  'yard.free': { ar: 'فاضي', en: 'Free' },
  'yard.teu': { ar: 'TEU', en: 'TEU' },
  'yard.pickBlock': { ar: 'اختار بلوك عشان تشوف الأماكن', en: 'Pick a block to see the slots' },
  'yard.tier': { ar: 'دور {n}', en: 'Tier {n}' },

  'tariff.title': { ar: 'التعريفة', en: 'Tariff' },
  'tariff.sub': { ar: 'الأيام المجانية وسعر اليوم، وبتتغير من هنا وبتسري على كل الحسابات', en: 'Free days and the daily rate; change them here and every calculation follows' },
  'tariff.freeDays': { ar: 'أيام مجانية للوارد', en: 'Free days, import' },
  'tariff.rate20': { ar: 'سعر اليوم — ٢٠ قدم', en: 'Daily rate — 20ft' },
  'tariff.rate40': { ar: 'سعر اليوم — ٤٠ قدم', en: 'Daily rate — 40ft' },
  'tariff.dg': { ar: 'مضاعف المواد الخطرة', en: 'Dangerous goods multiplier' },
  'tariff.oog': { ar: 'مضاعف خارج المقاس', en: 'Out of gauge multiplier' },
  'tariff.currency': { ar: 'العملة', en: 'Currency' },
  'tariff.source': { ar: 'المصدر', en: 'Source' },
  'tariff.updated': { ar: 'آخر تحديث {at} بواسطة {by}', en: 'Last changed {at} by {by}' },
  'tariff.saved': { ar: 'التعريفة اتحدثت، وكل الأرقام اتحسبت من جديد', en: 'Tariff updated; every figure recomputed' },
  'tariff.example': { ar: 'مثال: حاوية ٤٠ قدم قعدت ١٢ يوم', en: 'Example: a 40ft box after 12 days' },
  'tariff.locked': { ar: 'التعريفة بتتغير من حساب مدير التشغيل بس', en: 'Only the operations manager can change the tariff' },

  'people.title': { ar: 'الأفراد', en: 'People' },
  'people.sub': { ar: 'كل وظيفة في الساحة وصلاحيتها، وكل واحد عمل ايه النهاردة', en: 'Every position and its permissions, and what each person did today' },
  'people.position': { ar: 'الوظيفة', en: 'Position' },
  'people.shift': { ar: 'الوردية', en: 'Shift' },
  'people.pay': { ar: 'طريقة الأجر', en: 'Paid by' },
  'people.rate': { ar: 'الأجر', en: 'Rate' },
  'people.today': { ar: 'النهاردة', en: 'Today' },
  'people.moves': { ar: '{n} حركة', en: '{n} moves' },
  'people.payToday': { ar: 'مستحق النهاردة', en: 'Earned today' },
  'people.permissions': { ar: 'الصلاحيات', en: 'Permissions' },
  'people.add': { ar: 'ضيف شخص', en: 'Add a person' },
  'people.nameAr': { ar: 'الاسم بالعربي', en: 'Name in Arabic' },
  'people.nameEn': { ar: 'الاسم بالإنجليزي', en: 'Name in English' },
  'people.phone': { ar: 'الموبايل', en: 'Phone' },
  'people.added': { ar: 'الشخص اتضاف', en: 'The person was added' },
  'people.lastMove': { ar: 'آخر حركة', en: 'Last move' },
  'people.active': { ar: 'شغال', en: 'Active' },
  'people.inactive': { ar: 'موقوف', en: 'Inactive' },
  'people.all': { ar: 'كل الأفراد', en: 'Everyone' },

  'reports.title': { ar: 'التقارير', en: 'Reports' },
  'reports.sub': { ar: 'راكد ومتأخر وإشغال وإنتاجية — كله من نفس السجلات', en: 'Idle, overdue, occupancy and output — all from the same records' },
  'reports.idle': { ar: 'حاويات راكدة', en: 'Idle containers' },
  'reports.idleSub': { ar: 'قعدت ١٠ أيام أو أكتر', en: 'Ten days or more in the yard' },
  'reports.overdue': { ar: 'حاويات متأخرة', en: 'Overdue containers' },
  'reports.overdueSub': { ar: 'عدّت أيامها المجانية وبتكلف العميل', en: 'Past their free days and costing the customer' },
  'reports.occupancy': { ar: 'إشغال الساحة', en: 'Yard occupancy' },
  'reports.productivity': { ar: 'إنتاجية الأفراد', en: 'People output' },
  'reports.productivitySub': { ar: 'حركات النهاردة ومستحق كل واحد', en: "Today's moves and what each person earned" },
  'reports.totals': { ar: 'إجماليات النهاردة', en: "Today's totals" },
  'reports.accrued': { ar: 'مستحق في الساحة', en: 'Owed in the yard' },
  'reports.gateOuts': { ar: 'خروج من البوابة', en: 'Gate outs' },

  'import.title': { ar: 'استيراد البيان', en: 'Import a manifest' },
  'import.sub': { ar: 'ارفع ملف إكسل البيان، راجع كل صف، وبعدين احفظ', en: 'Upload the manifest sheet, review every row, then save' },
  'import.file': { ar: 'ملف البيان (xlsx أو csv)', en: 'Manifest file (xlsx or csv)' },
  'import.vessel': { ar: 'المركب', en: 'Vessel' },
  'import.preview': { ar: 'راجع الصفوف', en: 'Review the rows' },
  'import.commit': { ar: 'احفظ {n} حاوية', en: 'Save {n} containers' },
  'import.done': { ar: 'اتحفظ {n} حاوية على البيان', en: '{n} containers saved to the manifest' },
  'import.okRows': { ar: '{n} صف سليم', en: '{n} valid rows' },
  'import.badRows': { ar: '{n} صف فيه مشكلة', en: '{n} rows with a problem' },
  'import.row': { ar: 'صف', en: 'Row' },
  'import.err.container_number': { ar: 'رقم الحاوية غلط', en: 'Container number is wrong' },
  'import.err.duplicate': { ar: 'الحاوية موجودة بالفعل', en: 'This box is already in the system' },
  'import.unknownColumns': { ar: 'أعمدة مش معروفة واتخطت: {cols}', en: 'Columns not recognised and skipped: {cols}' },
  'import.sample': { ar: 'نزّل نموذج', en: 'Download a sample' },
  'import.needVessel': { ar: 'اختار المركب الأول', en: 'Pick the vessel first' },

  'audit.title': { ar: 'سجل الحركة', en: 'Audit trail' },
  'audit.sub': { ar: 'كل حركة على حاوية أو مركب أو تعريفة، مربوطة بهاش اللي قبلها', en: 'Every move on a box, a call or the tariff, chained to the hash before it' },
  'audit.chainOk': { ar: 'السلسلة سليمة — {n} سجل', en: 'Chain intact — {n} records' },
  'audit.chainBroken': { ar: 'السلسلة مكسورة عند #{seq}', en: 'Chain broken at #{seq}' },
  'audit.when': { ar: 'الوقت', en: 'When' },
  'audit.who': { ar: 'مين', en: 'Who' },
  'audit.what': { ar: 'عمل ايه', en: 'What' },
  'audit.subject': { ar: 'على ايه', en: 'On' },
  'audit.empty': { ar: 'مفيش حركات مسجلة', en: 'No recorded moves' },
  'audit.action.login_ok': { ar: 'دخول', en: 'Signed in' },
  'audit.action.login_failed': { ar: 'محاولة دخول فاشلة', en: 'Failed sign-in' },
  'audit.action.container_moved': { ar: 'نقل حاوية', en: 'Moved a container' },
  'audit.action.container_released': { ar: 'تسليم حاوية', en: 'Released a container' },
  'audit.action.photos_added': { ar: 'صور مضافة', en: 'Photos added' },
  'audit.action.manifest_imported': { ar: 'استيراد بيان', en: 'Manifest imported' },
  'audit.action.vessel_registered': { ar: 'تسجيل مركب', en: 'Vessel registered' },
  'audit.action.vessel_status': { ar: 'تحديث مركب', en: 'Vessel updated' },
  'audit.action.vessel_service': { ar: 'خدمة على مركب', en: 'Vessel service' },
  'audit.action.tariff_changed': { ar: 'تغيير التعريفة', en: 'Tariff changed' },
  'audit.action.staff_added': { ar: 'إضافة شخص', en: 'Person added' },
  'audit.action.staff_updated': { ar: 'تعديل شخص', en: 'Person updated' },
  'audit.action.warehouse_added': { ar: 'إضافة مخزن', en: 'Warehouse added' },
  'audit.action.warehouse_in': { ar: 'دخول بضاعة لمخزن', en: 'Goods loaded in' },
  'audit.action.warehouse_out': { ar: 'خروج بضاعة من مخزن', en: 'Goods loaded out' },
  'audit.action.demo_reset': { ar: 'تصفير الديمو', en: 'Demo reset' },
  'audit.action.profile_updated': { ar: 'تعديل الحساب', en: 'Profile updated' },
  'audit.action.password_changed': { ar: 'تغيير كلمة المرور', en: 'Password changed' },

  'settings.title': { ar: 'الإعدادات', en: 'Settings' },
  'settings.sub': { ar: 'التعريفة والحساب ولغة التطبيق', en: 'The tariff, your account and the app language' },
  'settings.tariff': { ar: 'تعريفة التخزين', en: 'Storage tariff' },
  'settings.account': { ar: 'حسابك', en: 'Your account' },
  'settings.demo': { ar: 'الديمو', en: 'Demo' },
  'settings.reset': { ar: 'رجّع بيانات الساحة للأصل', en: 'Reset the yard to its seed' },
  'settings.resetHint': { ar: 'بيمسح الحركات اللي عملتها ويرجع البيانات التجريبية', en: 'Clears the moves you made and restores the demo data' },
  'settings.resetDone': { ar: 'البيانات رجعت للأصل', en: 'The yard is back to its seed' },
  'settings.language': { ar: 'اللغة', en: 'Language' },
  'settings.theme': { ar: 'المظهر', en: 'Theme' },
  'settings.dark': { ar: 'ليلي', en: 'Dark' },
  'settings.light': { ar: 'نهاري', en: 'Light' },
  'settings.notify': { ar: 'تنبيهات الحاويات', en: 'Container alerts' },
  'settings.password': { ar: 'كلمة المرور', en: 'Password' },
  'settings.current': { ar: 'كلمة المرور الحالية', en: 'Current password' },
  'settings.next': { ar: 'كلمة المرور الجديدة', en: 'New password' },
  'settings.change': { ar: 'غيّر كلمة المرور', en: 'Change password' },
  'settings.changed': { ar: 'كلمة المرور اتغيرت', en: 'Password changed' },
  'settings.profileSaved': { ar: 'بياناتك اتحدثت', en: 'Your details are saved' },

  'alerts.title': { ar: 'تنبيهات', en: 'Alerts' },
  'alerts.freeEnding': { ar: 'أيام مجانية بتخلص', en: 'Free days ending' },
  'alerts.overdue': { ar: 'عدّت أيامها', en: 'Past free days' },
  'alerts.open': { ar: 'افتح الحاوية', en: 'Open the container' },
  'alerts.empty': { ar: 'مفيش تنبيهات', en: 'No alerts' },

  'card.title': { ar: 'بطاقة حاوية', en: 'Container card' },
  'card.sub': { ar: 'حالة الحاوية ومكانها في الساحة', en: 'Its state and slot in the yard' },
  'card.days': { ar: 'في الساحة', en: 'In the yard' },
  'card.freeLeft': { ar: 'باقي من الأيام المجانية', en: 'Free days left' },
  'card.due': { ar: 'المستحق لحد دلوقتي', en: 'Due so far' },
  'card.invalid': { ar: 'الرابط ده مش صالح', en: 'This link is not valid' },
  'card.vessel': { ar: 'المركب', en: 'Vessel' },

  'invoice.title': { ar: 'فاتورة', en: 'Invoice' },
  'invoice.no': { ar: 'رقم الفاتورة', en: 'Invoice no.' },
  'invoice.date': { ar: 'التاريخ', en: 'Date' },
  'invoice.to': { ar: 'إلى', en: 'To' },
  'invoice.reference': { ar: 'المرجع', en: 'Reference' },
  'invoice.line': { ar: 'البند', en: 'Line' },
  'invoice.qty': { ar: 'الكمية', en: 'Qty' },
  'invoice.rate': { ar: 'السعر', en: 'Rate' },
  'invoice.sum': { ar: 'المجموع', en: 'Amount' },
  'invoice.subtotal': { ar: 'الإجمالي', en: 'Total' },
  'invoice.freeNote': { ar: 'الأيام المجانية: {n} يوم — مش محسوبة', en: 'Free days: {n} — not charged' },
  'invoice.issued': { ar: 'صادرة من ساحة {yard}', en: 'Issued by {yard}' },
  'invoice.printHint': { ar: 'من المتصفح اختار «حفظ كـ PDF» لو عايز نسخة', en: 'Use the browser print dialog and choose “Save as PDF” for a copy' },

  'profile.title': { ar: 'الحساب', en: 'Account' },
  'profile.identity': { ar: 'بياناتك', en: 'Your details' },
  'profile.nameAr': { ar: 'الاسم بالعربي', en: 'Name in Arabic' },
  'profile.nameEn': { ar: 'الاسم بالإنجليزي', en: 'Name in English' },
  'profile.phone': { ar: 'الموبايل', en: 'Phone' },
  'profile.role': { ar: 'الدور', en: 'Role' },
  'profile.saved': { ar: 'اتحفظ', en: 'Saved' }
};

export function makeT(lang: Lang) {
  return (key: string, vars?: Record<string, string | number>) => {
    const entry = dict[key];
    let s = entry ? entry[lang] : key;
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace('{' + k + '}', String(v));
    return s;
  };
}

// Arabic-Indic digits are the same number: every numeric field reads them.
const AR_D = '٠١٢٣٤٥٦٧٨٩';
const FA_D = '۰۱۲۳۴۵۶۷۸۹';
export const latinDigits = (v: string) =>
  String(v).replace(/[٠-٩]/g, (d) => String(AR_D.indexOf(d))).replace(/[۰-۹]/g, (d) => String(FA_D.indexOf(d)));

export const bi = (v: { ar: string; en: string } | string | undefined, lang: Lang) =>
  !v ? '' : typeof v === 'string' ? v : v[lang];

// One clock for the whole app: 12-hour, Africa/Cairo, Western digits with an
// Arabic meridiem in Arabic and AM/PM in English.
export const TZ = 'Africa/Cairo';
export const TZ_LABEL = { ar: 'بتوقيت القاهرة', en: 'Cairo time' };

const activeLang = (): Lang => {
  if (typeof document !== 'undefined') {
    const l = document.documentElement.lang;
    if (l === 'ar' || l === 'en') return l;
  }
  if (typeof localStorage !== 'undefined') {
    const l = localStorage.getItem('pg_lang');
    if (l === 'ar' || l === 'en') return l;
  }
  return 'ar';
};

const hhmm = (d: Date) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: 'numeric', minute: '2-digit', hour12: true, timeZone: TZ
  }).formatToParts(d);
  const pick = (type: string) => (parts.find((x) => x.type === type) || {}).value || '';
  return { h: pick('hour'), m: pick('minute'), pm: pick('dayPeriod').toUpperCase() === 'PM' };
};

export const fmtTime = (iso: string, lang?: Lang) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const { h, m, pm } = hhmm(d);
  const L = lang || activeLang();
  return L === 'en' ? h + ':' + m + ' ' + (pm ? 'PM' : 'AM') : h + ':' + m + ' ' + (pm ? 'م' : 'ص');
};

export const fmtDate = (iso: string, lang?: Lang) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  // ar-EG sprinkles right-to-left marks between the date parts; inside an
  // isolated LTR cell they flip the order, so the marks are dropped here.
  return new Intl.DateTimeFormat((lang || activeLang()) === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ
  }).format(d).replace(/[\u200e\u200f\u061c]/g, '');
};

export const fmtDateTime = (iso: string, lang?: Lang) => fmtDate(iso, lang) + ' · ' + fmtTime(iso, lang);

// Short day label for a chart axis: 17/12 in Arabic, 17 Dec in English.
export const fmtDayShort = (date: string, lang?: Lang) => {
  const d = new Date(date + 'T12:00:00Z');
  if (Number.isNaN(d.getTime())) return date;
  return new Intl.DateTimeFormat((lang || activeLang()) === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
    day: '2-digit', month: 'short', timeZone: 'UTC'
  }).format(d).replace(/[\u200e\u200f\u061c]/g, '');
};

export const fmtHour = (hour: number, lang?: Lang) => {
  const h24 = ((hour % 24) + 24) % 24;
  const h = h24 % 12 === 0 ? 12 : h24 % 12;
  const pm = h24 >= 12;
  const L = lang || activeLang();
  return L === 'en' ? h + ':00 ' + (pm ? 'PM' : 'AM') : h + ':00 ' + (pm ? 'م' : 'ص');
};

export const fmtNum = (n: number) => n.toLocaleString('en-US');

// The mark is isolated from the surrounding Arabic with a left-to-right mark,
// so a price inside an Arabic sentence keeps its digits in the right order.
export const fmtMoney = (n: number, currency: 'USD' | 'EGP' = 'USD') =>
  '\u200e' + (currency === 'USD' ? '$' : 'EGP ') + n.toLocaleString('en-US', { maximumFractionDigits: 2 });
