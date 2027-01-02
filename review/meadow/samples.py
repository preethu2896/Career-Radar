"""Synthetic fixtures and independent expected facts. Run before browser benchmarks."""
from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pdfencrypt import StandardEncryption
import json
cases={
'graduate':('Asha Rao/EDUCATION/Bachelor of Science | Sample College | 2025 | GPA 3.6/SKILLS/Python, SQL/INTERNSHIPS/Research Intern | Sample Lab | Jun 2024 - Aug 2024/Collected sensor readings.',{'Name':['Asha Rao'],'Education':['Bachelor of Science'],'Skills':['Python','SQL'],'Internships':['Research Intern']}),
'career':('Mira Shah/Headline: Product Designer/Location: Pune, India/PROFESSIONAL SUMMARY/Designing accessible tools for teams./EXPERIENCE/Product Designer | Example Studio | Jan 2022 - Dec 2024 | Full-time/Improved checkout accessibility./UX Designer | Sample Works | Jan 2020 - Jun 2022/SKILLS/Figma, Communication, Research (UX, UI)/EDUCATION/Master of Design | Design Academy | 2018 - 2020/Bachelor of Arts | Example College | 2015 - 2018/PROJECTS/Open Atlas | City guides | React/Created a keyboard accessible map./CERTIFICATIONS/Accessibility Basics | Example Institute | 2024/AWARDS/Design Prize 2024/LANGUAGES/Hindi: Native, English: Fluent/PUBLICATIONS/Design for All | Example Journal | 2024/VOLUNTEERING/Mentor | Sample Club | 2023',{'Name':['Mira Shah'],'Headline':['Product Designer'],'Location':['Pune, India'],'Summary':['Designing accessible'],'Experience':['Product Designer','UX Designer'],'Skills':['Figma','Communication','Research (UX, UI)'],'Education':['Master of Design','Bachelor of Arts'],'Projects':['Open Atlas'],'Certifications':['Accessibility Basics'],'Achievements':['Design Prize'],'Languages':['Hindi','English'],'Publications':['Design for All'],'Volunteering':['Mentor']}),
'engineering':("Anne-Marie O'Connor/engineer@example.invalid/Phone: +1 202 555 0102/WORK EXPERIENCE/Software Engineer | Example Cloud | Jan 2021 - Dec 2023/PROJECTS/Paper Trail | TypeScript, SQLite/Archive | Python, Redis/SKILLS/TypeScript, Docker, SQL",{'Name':["Anne-Marie O'Connor"],'Email':['engineer@example.invalid'],'Phone':['202 555 0102'],'Experience':['Software Engineer'],'Projects':['Paper Trail','Archive'],'Skills':['TypeScript','Docker','SQL'],'Links':['github.com/controlled-example']}),
'operations':('Noor/CAREER OBJECTIVE/Improve warehouse operations./EMPLOYMENT HISTORY/Operations Manager | Example Logistics | 2018 - 2021/SKILLS/Leadership, Teamwork/ACHIEVEMENTS/Operations award/REFERENCES/Private Referee/hidden@example.invalid',{'Name':['Noor'],'Summary':['Improve warehouse'],'Experience':['Operations Manager'],'Skills':['Leadership','Teamwork'],'Achievements':['Operations award']}),
'multilingual':('José García/Kenntnisse/Python, Datenpflege (CRM, ERP)/Ausbildung/Bachelor of Arts | Beispiel Uni | 2020/Berufserfahrung/Data Analyst | Demo AG | 2021 - 2023',{'Name':['José García'],'Skills':['Python','Datenpflege (CRM, ERP)'],'Education':['Bachelor of Arts'],'Experience':['Data Analyst']}),
'columns':('Zoë Lee/Compétences/SQL, French editing/PROJECTS/City Guide | UX',{'Name':['Zoë Lee'],'Skills':['SQL','French editing'],'Projects':['City Guide']}),
'unsafe':('Alex Li/SKILLS/JavaScript/PROJECTS/<img src=x onerror=alert(1)>/REFERENCES/Private Referee/hidden@example.invalid',{'Name':['Alex Li'],'Skills':['JavaScript']}),
'scan':('',{}),'locked':('Sample Only',{}),'pages':('Too many pages',{}),'broken':('',{})}
for key,(raw,facts) in cases.items():
 path='public/pdf/'+key+'.pdf'
 if key=='broken':open(path,'wb').write(b'%PDF-invalid');continue
 c=Canvas(path,invariant=1,encrypt=StandardEncryption('fixture-only') if key=='locked' else None)
 for n in range(21 if key=='pages' else 1):
  if key=='scan':
   from PIL import Image,ImageDraw
   im=Image.new('RGB',(480,120),'white');ImageDraw.Draw(im).text((10,10),'Sample scanned document',fill='black');c.drawInlineImage(im,45,640)
  for i,line in enumerate(raw.split('/')):
   col=key=='columns' and i>=3
   c.setFont('Helvetica-Bold' if not i or line.isupper() else 'Helvetica',14 if i==0 else 11)
   c.drawString(310 if col else 40,790-22*(i-2 if col else i),line)
  if key=='engineering':c.linkURL('https://github.com/controlled-example',(30,750,180,780))
  if key=='unsafe':c.linkURL('https://user:secret@example.invalid/',(20,720,80,750))
  c.showPage()
 c.save()
json.dump({k:f for k,(_,f) in cases.items()},open('public/expected.json','w'),ensure_ascii=False,indent=2)
