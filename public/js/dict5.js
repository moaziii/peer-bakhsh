/* Dictionary part 5: Phase 3 — purchasing, payables, accounts & funds ledger, helpline workflow, FAQ, feedback. Format: [key, English, اردو] */
export const PART5 = [
['edit', `Edit`, `ترمیم`], ['nav.faq', `FAQ`, `عام سوالات`],
/* ---- admin nav ---- */
['adm.suppliers', `Suppliers`, `سپلائرز`], ['adm.purchases', `Purchase orders`, `خریداری آرڈر`], ['adm.payables', `Payables`, `واجب الادا رقم`], ['adm.accounts', `Accounts`, `اکاؤنٹس`], ['adm.ledger', `Ledger`, `کھاتہ`], ['adm.faq', `FAQ`, `عام سوالات`],
/* ---- suppliers ---- */
['sup.add', `Add supplier`, `سپلائر شامل کریں`], ['sup.contact', `Contact person`, `رابطہ شخص`], ['sup.address', `Address`, `پتہ`], ['sup.balance', `We owe`, `واجب الادا`],
['sup.return', `Return goods to supplier`, `سپلائر کو مال واپس`], ['sup.return.d', `Stock goes down and a credit note is created that can be set against a future bill.`, `اسٹاک کم ہوگا اور کریڈٹ نوٹ بنے گا جو آئندہ بل میں منہا ہو سکتا ہے۔`],
/* ---- purchase orders ---- */
['po.new', `New purchase order`, `نیا خریداری آرڈر`], ['po.supplier', `Supplier`, `سپلائر`], ['po.expected', `Expected date`, `متوقع تاریخ`], ['po.unitCost', `Unit cost`, `فی یونٹ قیمت`], ['po.addline', `Add item`, `آئٹم شامل کریں`], ['po.total', `Total`, `کل`],
['po.nosup', `Add a supplier first.`, `پہلے سپلائر شامل کریں۔`], ['po.threshold', `Orders above PKR {n} need approval from a different person.`, `{n} روپے سے اوپر کے آرڈر کی منظوری کوئی دوسرا شخص دے گا۔`],
['po.submit', `Submit`, `جمع کریں`], ['po.approve', `Approve`, `منظور کریں`], ['po.reject', `Send back`, `واپس بھیجیں`], ['po.receive', `Receive goods`, `مال وصول کریں`], ['po.close', `Close short`, `کم مال پر بند کریں`], ['po.cancel', `Cancel order`, `آرڈر منسوخ`],
['po.reason', `Reason`, `وجہ`], ['po.by', `Created by`, `بنانے والا`], ['po.approvedBy', `Approved by`, `منظور کنندہ`], ['po.ordered', `Ordered`, `آرڈر`], ['po.received', `Received`, `وصول`], ['po.damaged', `Damaged`, `خراب`], ['po.left', `Left`, `باقی`],
['po.grns', `Goods received`, `وصول شدہ مال`], ['po.history', `History`, `تاریخ`], ['po.invoice', `Supplier invoice no.`, `سپلائر بل نمبر`], ['po.receive.d', `Only good items go into stock. Damaged items are recorded, flagged and not billed.`, `صرف ٹھیک مال اسٹاک میں جاتا ہے۔ خراب مال درج ہوتا ہے، انتباہ بنتا ہے اور بل میں شامل نہیں ہوتا۔`],
['po.received.ok', `Goods received. Bill {b} created.`, `مال وصول ہو گیا۔ بل {b} بن گیا۔`],
['po.st.draft', `Draft`, `مسودہ`], ['po.st.pending_approval', `Waiting for approval`, `منظوری کا انتظار`], ['po.st.ordered', `Ordered`, `آرڈر ہو گیا`], ['po.st.partial', `Partly received`, `جزوی وصول`], ['po.st.received', `Received`, `مکمل وصول`], ['po.st.cancelled', `Cancelled`, `منسوخ`],
['po.h.create', `Created`, `بنایا گیا`], ['po.h.edit', `Edited`, `ترمیم`], ['po.h.submit', `Sent for approval`, `منظوری کے لیے بھیجا`], ['po.h.ordered', `Ordered`, `آرڈر ہوا`], ['po.h.approve', `Approved`, `منظور`], ['po.h.reject', `Sent back`, `واپس`], ['po.h.cancel', `Cancelled`, `منسوخ`], ['po.h.close_short', `Closed short`, `کم مال پر بند`], ['po.h.receive', `Goods received`, `مال وصول`],
/* ---- payables ---- */
['pay.owed', `Total owed to suppliers`, `سپلائرز کو کل واجب الادا`], ['pay.showall', `Show settled too`, `ادا شدہ بھی دکھائیں`], ['pay.ref', `Reference`, `حوالہ`], ['pay.due', `Due`, `باقی`], ['pay.pay', `Record payment`, `ادائیگی درج کریں`], ['pay.credit', `Credit note`, `کریڈٹ نوٹ`], ['pay.applycredit', `Use credit`, `کریڈٹ استعمال کریں`],
['pay.method', `Method`, `طریقہ`], ['pay.txref', `Transaction / cheque no.`, `ٹرانزیکشن / چیک نمبر`], ['pay.st.open', `Unpaid`, `غیر ادا`], ['pay.st.partial', `Part paid`, `جزوی ادا`], ['pay.st.settled', `Settled`, `ادا شدہ`],
['pm.cash', `Cash`, `نقد`], ['pm.bank', `Bank transfer`, `بینک ٹرانسفر`], ['pm.cheque', `Cheque`, `چیک`], ['pm.wallet', `Mobile wallet`, `موبائل والٹ`],
/* ---- accounts / ledger ---- */
['acc.rules', `Each fund is kept separate. Zakat and fitrana are restricted: they cannot be moved to other funds or used for purchases. Mistakes are fixed by a visible reversal, never by editing.`, `ہر فنڈ الگ رکھا جاتا ہے۔ زکوٰۃ اور فطرانہ محدود ہیں: انہیں دوسرے فنڈ میں منتقل یا خریداری میں استعمال نہیں کیا جا سکتا۔ غلطی ظاہری الٹ اندراج سے درست ہوتی ہے، ترمیم سے نہیں۔`],
['acc.total', `All funds`, `تمام فنڈ`], ['acc.stockvalue', `Stock value (at cost)`, `اسٹاک کی مالیت (لاگت پر)`], ['acc.pendingpo', `Orders waiting approval`, `منظوری کے منتظر آرڈر`], ['acc.openpo', `Open orders`, `کھلے آرڈر`],
['acc.locked', `Books closed up to {d}`, `{d} تک حساب بند`], ['acc.unposted', `Closed shifts not yet in the books`, `بند شفٹس جو کھاتے میں درج نہیں`], ['acc.unposted.d', `Record a shift's net sales into a fund — once.`, `شفٹ کی خالص فروخت ایک بار کسی فنڈ میں درج کریں۔`], ['acc.post', `Record to fund`, `فنڈ میں درج کریں`],
['acc.settings', `Accounts settings`, `اکاؤنٹس کی ترتیبات`], ['acc.lock', `Close books up to`, `حساب بند کرنے کی تاریخ`], ['acc.lock.d', `No entries can be added or reversed on or before this date.`, `اس تاریخ تک کوئی اندراج نہیں ہو سکے گا۔`],
['acc.threshold', `Purchase approval above (PKR)`, `اس رقم سے اوپر خریداری کی منظوری (روپے)`], ['acc.threshold.d', `0 = no approval step`, `0 = منظوری درکار نہیں`], ['acc.restrictedpurch', `Allow restricted funds to pay for purchases`, `محدود فنڈ سے خریداری کی اجازت`], ['acc.funds', `Funds`, `فنڈز`], ['acc.restricted', `Restricted`, `محدود`],
['led.income', `Income`, `آمدن`], ['led.expense', `Expense`, `اخراجات`], ['led.transfer', `Transfer between funds`, `فنڈز کے درمیان منتقلی`], ['led.transfer.d', `Needs committee approval right and a written reason. Restricted funds cannot be moved out.`, `کمیٹی کی اجازت اور تحریری وجہ ضروری ہے۔ محدود فنڈ سے منتقلی ممکن نہیں۔`],
['led.fund', `Fund`, `فنڈ`], ['led.allfunds', `All funds`, `تمام فنڈ`], ['led.category', `Category`, `زمرہ`], ['led.amount', `Amount`, `رقم`], ['led.date', `Date`, `تاریخ`], ['led.voucher', `Voucher no.`, `واؤچر نمبر`], ['led.from', `From`, `سے`], ['led.to', `To`, `تک`],
['led.void', `Reverse entry`, `اندراج الٹائیں`], ['led.void.d', `A new opposite entry is added. The original stays visible.`, `ایک الٹا اندراج شامل ہوگا۔ اصل اندراج نظر آتا رہے گا۔`], ['led.voided', `Reversed by {n}`, `{n} سے الٹایا گیا`], ['led.reversal', `Reversal`, `الٹ اندراج`],
['led.supplierhint', `Supplier payments are recorded from Payables so the bill is updated.`, `سپلائر کی ادائیگی "واجب الادا" سے درج کریں تاکہ بل اپ ڈیٹ ہو۔`],
['led.k.income', `Income`, `آمدن`], ['led.k.expense', `Expense`, `خرچ`], ['led.k.transfer_in', `Transfer in`, `منتقلی وصول`], ['led.k.transfer_out', `Transfer out`, `منتقلی روانہ`],
['cat.donation', `Donation`, `عطیہ`], ['cat.grant', `Grant`, `گرانٹ`], ['cat.store_sales', `Store sales`, `اسٹور کی فروخت`], ['cat.other_income', `Other income`, `دیگر آمدن`],
['cat.supplier_payment', `Supplier payment`, `سپلائر ادائیگی`], ['cat.salaries', `Salaries`, `تنخواہیں`], ['cat.utilities', `Utilities`, `یوٹیلیٹیز`], ['cat.ro_plant', `RO plant`, `آر او پلانٹ`], ['cat.wells', `Wells`, `کنویں`], ['cat.sanitation', `Sanitation`, `صفائی`], ['cat.welfare_aid', `Welfare aid`, `فلاحی امداد`], ['cat.transport', `Transport`, `ٹرانسپورٹ`], ['cat.other_expense', `Other expense`, `دیگر اخراجات`],
/* ---- stock / alerts / errors added in phase 3 ---- */
['mv.purchase', `Purchase received`, `خریداری وصول`], ['mv.supplier_return', `Returned to supplier`, `سپلائر کو واپس`],
['al.damaged_goods', `Damaged goods received`, `خراب مال وصول ہوا`], ['al.price_variance', `Invoice price differs from order`, `بل کی قیمت آرڈر سے مختلف`],
['e.period_locked', `This period is closed. Entries cannot be added or reversed.`, `یہ مدت بند ہے۔ اندراج نہیں ہو سکتا۔`], ['e.fund_insufficient', `Not enough balance in this fund.`, `اس فنڈ میں رقم کافی نہیں۔`], ['e.restricted_fund', `This fund is restricted and cannot be used this way.`, `یہ فنڈ محدود ہے، اس طرح استعمال نہیں ہو سکتا۔`],
['e.over_receipt', `Received quantity is more than ordered.`, `وصول شدہ مقدار آرڈر سے زیادہ ہے۔`], ['e.use_bill_payment', `Pay suppliers from the Payables page.`, `سپلائر کی ادائیگی "واجب الادا" صفحے سے کریں۔`], ['e.bad_fund', `Unknown fund.`, `نامعلوم فنڈ۔`],
['e.fund_in_use', `This fund has entries and cannot be removed.`, `اس فنڈ میں اندراجات ہیں، ہٹایا نہیں جا سکتا۔`], ['e.already_posted', `Already recorded in the books.`, `پہلے ہی کھاتے میں درج ہے۔`], ['e.already_rated', `This ticket has already been rated. Thank you.`, `اس ٹکٹ پر رائے پہلے ہی دی جا چکی ہے۔ شکریہ۔`], ['e.bad_action', `Action not allowed.`, `یہ عمل ممکن نہیں۔`],
/* ---- helpline workflow ---- */
['tks.waiting', `Waiting for caller`, `کال کرنے والے کا انتظار`], ['tks.closed', `Closed`, `بند`],
['tk.log', `Log a call / visit`, `کال / آمد درج کریں`], ['tk.assignee', `Assigned to`, `ذمہ دار`], ['tk.priority', `Priority`, `ترجیح`], ['tk.p.normal', `Normal`, `عام`], ['tk.p.high', `High`, `فوری`],
['tk.due', `Reply by`, `جواب کی آخری حد`], ['tk.overdue', `Overdue`, `تاخیر`], ['tk.f.active', `Active`, `فعال`], ['tk.f.mine', `Assigned to me`, `میرے ذمے`],
['tk.s.open', `Open`, `کھلے`], ['tk.s.overdue', `Overdue`, `تاخیر شدہ`], ['tk.s.avg', `Avg. time to resolve`, `اوسط حل وقت`], ['tk.s.sla', `Resolved in time`, `وقت پر حل`], ['tk.s.rating', `Caller rating`, `رائے کی اوسط`],
['tk.hint', `Suggestion (rule-based):`, `تجویز (اصولوں پر مبنی):`], ['tk.hint.d', `Advice only — you decide.`, `صرف مشورہ — فیصلہ آپ کا ہے۔`], ['tk.hint.faq', `Related answers`, `متعلقہ جوابات`],
['tk.reply', `Reply to caller`, `کال کرنے والے کو جواب`], ['tk.reply.d', `The caller can see this. It is queued in the outbox for a person to send.`, `یہ کال کرنے والے کو نظر آئے گا اور آؤٹ باکس میں بھیجنے کے لیے رکھا جائے گا۔`],
['tk.note', `Internal note (private)`, `اندرونی نوٹ (خفیہ)`], ['tk.notes', `Internal notes`, `اندرونی نوٹس`], ['tk.replies', `Replies sent`, `بھیجے گئے جوابات`], ['tk.history', `History`, `تاریخ`],
['tk.survey', `Caller feedback`, `کال کرنے والے کی رائے`], ['tk.survey.wait', `Waiting for feedback`, `رائے کا انتظار`],
/* ---- FAQ ---- */
['faq.add', `Add FAQ`, `سوال شامل کریں`], ['faq.edit', `Edit FAQ`, `سوال میں ترمیم`], ['faq.q', `Question`, `سوال`], ['faq.a', `Answer`, `جواب`], ['faq.kw', `Keywords (comma separated)`, `کلیدی الفاظ (کاما سے الگ)`], ['faq.published', `Show on website`, `ویب سائٹ پر دکھائیں`], ['faq.hidden', `Hidden`, `پوشیدہ`],
['faq.d', `Answers shown on the public FAQ page and suggested to agents. Keep them short and respectful.`, `یہ جوابات عوامی صفحے پر نظر آتے ہیں اور ایجنٹ کو تجویز ہوتے ہیں۔ مختصر اور باادب رکھیں۔`], ['faq.confirm', `Remove this question?`, `یہ سوال ہٹائیں؟`],
['faq.title', `Frequently asked questions`, `اکثر پوچھے جانے والے سوالات`], ['faq.lead', `Quick answers about applying, documents, your card and your privacy.`, `درخواست، دستاویزات، کارڈ اور رازداری کے بارے میں فوری جوابات۔`], ['faq.more', `Did not find your answer?`, `جواب نہیں ملا؟`],
/* ---- public ticket status / feedback ---- */
['tk.check', `Check my request`, `اپنی شکایت / درخواست دیکھیں`], ['tk.check.lead', `Enter the ticket number we gave you and the mobile number you used.`, `ہمارا دیا ہوا ٹکٹ نمبر اور اپنا موبائل نمبر درج کریں۔`], ['tk.no', `Ticket number`, `ٹکٹ نمبر`], ['tk.lookup', `Check`, `دیکھیں`],
['tk.notfound', `No matching request found. Please check the number and mobile.`, `کوئی ریکارڈ نہیں ملا۔ نمبر اور موبائل دوبارہ دیکھیں۔`], ['tk.noreply', `We have not replied yet. Our team will get back to you soon.`, `ابھی جواب نہیں آیا۔ ہماری ٹیم جلد رابطہ کرے گی۔`], ['tk.replies.pub', `Our replies`, `ہمارے جوابات`],
['fb.title', `How did we do?`, `ہماری خدمت کیسی رہی؟`], ['fb.lead', `Your feedback helps us serve families better.`, `آپ کی رائے ہمیں بہتر خدمت میں مدد دیتی ہے۔`], ['fb.rate', `Rate our help`, `ہماری مدد کو جانچیں`], ['fb.code', `Feedback code (from our message)`, `رائے کا کوڈ (ہمارے پیغام سے)`],
['fb.rating', `Your rating`, `آپ کی درجہ بندی`], ['fb.comment', `Comment`, `تبصرہ`], ['fb.pick', `Please choose a rating.`, `براہِ کرم درجہ بندی منتخب کریں۔`], ['fb.thanks', `Thank you. We value your feedback.`, `شکریہ۔ آپ کی رائے ہمارے لیے اہم ہے۔`], ['fb.low', `If you were not satisfied, a team member will call you back.`, `اگر آپ مطمئن نہیں تھے تو ہمارا ساتھی آپ سے دوبارہ رابطہ کرے گا۔`],
/* ---- home redesign ---- */
['home.chip', `Clean water, every day`, `ہر روز صاف پانی`], ['home.card.e', `Community store`, `کمیونٹی اسٹور`], ['home.card.h', `One card. Quiet, respectful shopping.`, `ایک کارڈ۔ باوقار اور پرسکون خریداری۔`],
['home.card.p', `Verified families receive a digital member card. At the counter it is scanned like any other card, so nobody sees a list and nobody is singled out.`, `تصدیق شدہ خاندانوں کو ڈیجیٹل ممبر کارڈ ملتا ہے۔ کاؤنٹر پر یہ عام کارڈ کی طرح اسکین ہوتا ہے، اس لیے کوئی فہرست نظر نہیں آتی اور کسی کو الگ نہیں دکھایا جاتا۔`],
['home.card.back', `Show this QR at the counter to get member prices.`, `ممبر قیمت کے لیے کاؤنٹر پر یہ کیو آر دکھائیں۔`],
/* ---- brand slogan (from the official logo) ---- */
['tagline', `Serving Humanity`, `خدمتِ انسانیت عبادت ہے`], ['slogan.line', `Care · Support · Empower`, `دیکھ بھال · سہارا · بااختیار`],
['top.msg', `Serving Humanity · Care · Support · Empower`, `خدمتِ انسانیت عبادت ہے`],
];
