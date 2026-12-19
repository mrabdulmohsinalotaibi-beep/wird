export const NAMES='الفاتحة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس'.split('|');
export const COUNTS=[7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
export const WEEK=['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
export const dateISO=(d=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
export function datesFrom(start,kind,end){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(start)) throw Error('حدد بداية الخطة.');
 const first=new Date(start+'T12:00:00Z');if(!Number.isFinite(+first)||first.toISOString().slice(0,10)!==start)throw Error('تاريخ البداية غير صحيح.');
 const last=new Date(first);if(kind==='week')last.setUTCDate(first.getUTCDate()+6);else if(kind==='month'){const h=hijriParts(start),next=hijriDates(shiftHijriMonth(hijriKey(start),1));if(!next.length)throw Error('هذا الشهر خارج النطاق المدعوم.');last.setTime(+new Date(next[Math.min(h.d,next.length)-1]+'T12:00Z')-86400000)}else {if(!/^\d{4}-\d{2}-\d{2}$/.test(end))throw Error('حدد نهاية الخطة.');last.setTime(+new Date(end+'T12:00:00Z'));if(!Number.isFinite(+last)||last.toISOString().slice(0,10)!==end)throw Error('تاريخ النهاية غير صحيح.')}
 if(!Number.isFinite(+last)||last<first||last-first>366*86400000)throw Error('اختر فترة صحيحة لا تتجاوز سنة.');
 const ds=[];for(let t=+first;t<=+last;t+=86400000){const x=new Date(t);ds.push({d:x.toISOString().slice(0,10),day:x.getUTCDay()});}return ds;
}
export function plan(p){
 const dayset=new Set(p.days.map(Number));const rev=new Set(p.review.map(Number));
 if([...dayset,...rev].some(d=>d===5||d===6))throw Error('الجمعة والسبت إجازة ولا تُجدول فيهما حصص.');
 if(!dayset.size)throw Error('اختر يوم تسميع واحدًا على الأقل.');
 if([...rev].some(d=>!dayset.has(d)))throw Error('أيام المراجعة يجب أن تكون ضمن أيام التسميع.');
 const ds=datesFrom(p.start,p.kind,p.end).filter(x=>dayset.has(x.day));
 const spans=[p.range,...(p.more||[])];const verses=[];
 for(const s of spans){if(!Number.isInteger(s.s)||!COUNTS[s.s]||!Number.isInteger(s.from)||!Number.isInteger(s.to)||s.from<1||s.from>s.to||s.to>COUNTS[s.s])throw Error('تحقق من بداية الآيات ونهايتها لكل سورة.');for(let j=s.from;j<=s.to;j++)verses.push([s.s,j]);}
 const h=ds.filter(x=>!rev.has(x.day)).length;if(!h)throw Error('لا يوجد يوم مخصص للحفظ في الفترة المختارة.');
 const size=p.pace?Number(p.pace):Math.ceil(verses.length/h);
 if(!Number.isInteger(size)||size<1||size>6236)throw Error('أدخل عدد آيات صحيحًا.');
 if(h*size<verses.length)throw Error('المدة لا تكفي لهذا المقدار. زِد المدة أو عدد الآيات في الحصة.');
 const chunks=(v)=>v.reduce((a,[s,i])=>{const last=a.at(-1);if(last&&last.s===s&&last.to===i-1)last.to=i;else a.push({s,from:i,to:i});return a},[]);
 let pos=0, last=0;const rows=[];
 for(const x of ds){if(rev.has(x.day)){rows.push({date:x.d,type:'مراجعة',spans:chunks(verses.slice(last,pos))});last=pos;}else if(pos<verses.length){rows.push({date:x.d,type:'حفظ',spans:chunks(verses.slice(pos,pos+size))});pos+=size;}}
 return rows;
}

export const HIJRI_MONTHS=['محرّم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة'];
const hf=new Intl.DateTimeFormat('en-US-u-ca-islamic-umalqura-nu-latn',{year:'numeric',month:'numeric',day:'numeric',timeZone:'UTC'});
const pad=x=>String(x).padStart(2,'0');
const dayMs=86400000;
export function hijriParts(iso){
 const t=typeof iso==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(iso)?new Date(iso+'T12:00Z'):null;
 if(!t||!Number.isFinite(+t)||t.toISOString().slice(0,10)!==iso)return null;
 const p=Object.fromEntries(hf.formatToParts(t).map(({type,value})=>[type,value]));
 return {y:+p.year,m:+p.month,d:+p.day,w:t.getUTCDay()};
}
export const hijriKey=iso=>{const h=hijriParts(iso);return h?'h'+h.y+'-'+pad(h.m):'';};
const aDigits=s=>s.replace(/[0-9]/g,x=>'٠١٢٣٤٥٦٧٨٩'[x]);
export const formatHijriDay=iso=>{const h=hijriParts(iso);return h?WEEK[h.w]+'، '+aDigits(String(h.d))+' '+HIJRI_MONTHS[h.m-1]:'';};
export const formatHijriFull=iso=>{const h=hijriParts(iso);return h?formatHijriDay(iso)+' '+aDigits(String(h.y))+' هـ':'';};
export const showHijriDate=iso=>{const h=hijriParts(iso);return h?h.y+'-'+pad(h.m)+'-'+pad(h.d):'';};
const monthCache=new Map();
export function hijriDates(key){
 if(monthCache.has(key))return monthCache.get(key);
 const m=/^h(13[5-9]\d|14\d\d|1500)-(0[1-9]|1[0-2])$/.exec(key);if(!m)return [];
 const y=+m[1],mo=+m[2];
 // Binary-search days around the Hijri epoch estimate, comparing actual Umm al-Qura parts.
 const approx=Date.UTC(622,6,19,12)+Math.round(((y-1)*354.367+(mo-1)*29.531))*dayMs;
 let lo=-12,hi=12;
 const target=y*10000+mo*100+1;
 while(lo<hi){const md=Math.floor((lo+hi)/2);const p=hijriParts(new Date(approx+md*dayMs).toISOString().slice(0,10));if(p.y*10000+p.m*100+p.d<target)lo=md+1;else hi=md;}
 const first=approx+lo*dayMs, arr=[];
 for(let i=0;i<31;i++){const iso=new Date(first+i*dayMs).toISOString().slice(0,10),p=hijriParts(iso);if(p.y!==y||p.m!==mo||p.d!==i+1)break;arr.push(iso);}
 if(arr.length>=29){Object.freeze(arr);monthCache.set(key,arr);return arr;}
 return [];
}
const normalize=s=>String(s??'').trim().replace(/[٠-٩۰-۹]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.includes(c)?c.charCodeAt(0)-1632:c.charCodeAt(0)-1776)).replaceAll('/','-');
export const parseHijriDate=s=>{const m=/^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalize(s));return m?hijriDates('h'+m[1]+'-'+pad(+m[2]))[+m[3]-1]||'':'';};
export const readHijriMonth=s=>{const m=/^(\d{4})-(\d{1,2})$/.exec(normalize(s));const k=m?'h'+m[1]+'-'+pad(+m[2]):'';return hijriDates(k).length?k:'';};
export const shiftHijriMonth=(p,d)=>{const n=Number(p.slice(1,5))*12+Number(p.slice(6))-1+d;return 'h'+Math.floor(n/12)+'-'+pad(n%12+1);};
export function normalizeSaudiMobile(raw){
 const s=String(raw??'').trim().replace(/[٠-٩۰-۹]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.includes(c)?c.charCodeAt(0)-1632:c.charCodeAt(0)-1776)).replace(/[\s()\-]/g,'');
 if(/^05\d{8}$/.test(s))return '966'+s.slice(1);
 if(/^(?:\+|00)?9665\d{8}$/.test(s))return s.replace(/^(?:\+|00)/,'');
 return '';
}
export function dailyReportText({student,record,day,teacherName='',demo=false}){
 const line=[demo?'وِرد الذات | رصد تجريبي لا يُرسل':'وِرد الذات | رصد التسميع اليومي','التاريخ: '+formatHijriFull(day),'الطالب: '+student.name];
 if(teacherName)line.push('المعلم: '+teacherName);
 line.push('الحضور: '+(record.attendance||'غير محدد'));
 if(record.memo)line.push('الحفظ: '+record.memo);
 if(record.review)line.push('المراجعة: '+record.review);
 if(record.rating&&record.rating!=='لم يُقيَّم')line.push('التقدير: '+record.rating);
 if(record.next)line.push('المطلوب القادم: '+record.next);
 return line.join('\n');
}
export function dailyWhatsAppLink(entry){
 if(entry.demo)return '';
 const n=normalizeSaudiMobile(entry.student?.guardianMobile);
 if(!n||!entry.record||!hijriParts(entry.day))return '';
 return 'https://wa.me/'+n+'?text='+encodeURIComponent(dailyReportText(entry));
}
export function reportDays(selected,weekly=false){
 if(!hijriParts(selected))return [];
 const t=new Date(selected+'T12:00Z');
 if(weekly)t.setUTCDate(t.getUTCDate()-t.getUTCDay());
 return Array.from({length:weekly?7:1},(_,i)=>new Date(+t+86400000*i).toISOString().slice(0,10));
}
export function periodReportText(entry){
 if(!entry.weekly)return dailyReportText(entry);
 const rows=entry.records.map(x=>dailyReportText({...entry,record:x,day:x.d,demo:false}).split('\n').slice(entry.teacherName?4:3).join('\n')).map((x,i)=>formatHijriFull(entry.records[i].d)+'\n'+x);
 return [(entry.demo?'وِرد الذات | تقرير أسبوعي تجريبي لا يُرسل':'وِرد الذات | تقرير التسميع الأسبوعي'),
  'من '+formatHijriFull(entry.days[0])+' إلى '+formatHijriFull(entry.days.at(-1)), 'الطالب: '+entry.student.name,
  entry.teacherName?'المعلم: '+entry.teacherName:'',...rows].filter(Boolean).join('\n\n');
}
export function periodWhatsAppLink(entry){
 if(entry.demo)return '';
 if(!entry.weekly)return dailyWhatsAppLink(entry);
 const number=normalizeSaudiMobile(entry.student?.guardianMobile);
 if(!number||!entry.records?.length||entry.days?.length!==7)return '';
 return 'https://wa.me/'+number+'?text='+encodeURIComponent(periodReportText(entry));
}

export function isWeekend(iso){
 const w=hijriParts(iso)?.w;return w===5||w===6;
}
export function lastTeachingDay(iso){
 if(!hijriParts(iso))return '';
 let t=+new Date(iso+'T12:00Z'),d=iso;
 while(isWeekend(d)){t-=86400000;d=new Date(t).toISOString().slice(0,10);}
 return d;
}

export function readonlySheetURL(site,studentId,period){
 if(typeof studentId!=='string'||!/^[a-zA-Z0-9-]{1,50}$/.test(studentId))return '';
 const u=new URL('/read/'+studentId,site);
 if(u.protocol!=='https:'&&u.hostname!=='127.0.0.1'&&u.hostname!=='localhost')return '';
 if(hijriDates(period).length)u.searchParams.set('month',period);
 return u.href;
}
export function readonlyWhatsAppURL(site,id,month,number,{demo=false}={}){
 const n=normalizeSaudiMobile(number);
 if(demo||!n)return '';
 const url=readonlySheetURL(site,id,month);
 return url?'https://wa.me/'+n+'?text='+encodeURIComponent('السلام عليكم ورحمة الله وبركاته.\nورقة متابعة التسميع الشهرية في وِرد الذات متاحة للقراءة فقط من حساب ولي الأمر المدعو:\n'+url):'';
}
