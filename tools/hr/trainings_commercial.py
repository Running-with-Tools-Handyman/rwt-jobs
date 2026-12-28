"""Commercial-construction trainings, fixes and hands-on checklists (Dec 28, 2026).

The owner approved these after the OSHA audit: 10 new trainings, fixes to 5 existing ones, and tests brought in
line with what OSHA's rules ask training to cover. STARTER CONTENT FOR THE OWNER TO REVIEW. Written from the OSHA
construction standards (29 CFR 1926). OSHA does not approve or certify tests or apps, and an online lesson never
replaces hands-on training by a qualified or competent person.

trainings.py merges this over the catalog:
  DROP       title -> question numbers (0-based, in the merged list) removed because another question asks the same thing
  FIX        title -> changes: replace=[(old, new)], more=lesson text added, questions=[...], qreplace=[(old, new)], fields
  NEW        whole new trainings
  PRACTICAL  title -> what the trainer must watch the person do before signing off
"""


def q(question, choices, answer, explain):
    assert 0 <= answer < len(choices)
    return (question, choices, answer, explain)


DROP = {
    'Fall protection': [7, 9],
    'Ladders and stairways': [5, 8],
    'Scaffolds': [5, 7, 8],
    'Hazard communication (chemicals and SDS)': [5, 6, 7, 8],
    'Personal protective equipment': [5, 6, 8],
    'Power tools and hand tools': [5],
    'Electrical safety': [5, 8],
    'Lockout/tagout (hazardous energy)': [5, 7, 8],
    'Silica and dust': [5, 7, 8],
    'Lead-safe work practices (EPA RRP)': [5, 7, 9],
    'Respiratory protection': [5, 6, 7],
    'Heat and cold stress': [5, 6, 7],
    'Fire prevention and hot work': [5, 6, 7, 8, 9],
    'Excavation and trenching': [5, 6],
    'Confined spaces': [6],
    'Material handling and back safety': [6],
    'First aid, CPR and bloodborne pathogens': [8, 9],
    'Driving and vehicle safety': [5, 7],
    'Aerial lifts (boom lifts)': [6, 7, 8],
    'Scissor lifts': [5],
    'Forklifts and telehandlers': [6, 7, 9],
    'Heavy equipment (skid steers, mini excavators, backhoes)': [8],
    'Electrical trade work': [5],
    'Plumbing': [5, 8],
    'Welding, cutting and brazing': [5, 7, 8, 9],
    'Painting and coatings': [7],
    'Drywall and finishing': [7, 8, 9],
}

HOUR = ('at least 30 minutes after', 'at least an hour after')

FIX = {
    # ---- the five fixes from the audit ----
    'Personal protective equipment': dict(
        more='''## It has to fit you
- Since January 13, 2025, OSHA's construction rule says PPE must properly fit each worker who has to wear it (1926.95(c)). One size does not fit all.
- Too big is dangerous: a loose harness can let you slip out, a loose vest or glove can catch, and gaps let dust and chips into your eyes. Too small can keep a harness or hard hat from working at all.
- Try it on before the job. Bend, reach and climb in it. Hard hat snug and level, glasses close to your face, gloves that let you grip, harness straps snug with only a flat hand fitting under the leg straps.
- If it doesn't fit, tell the office before you start. The company gets you a size that does, at no cost to you.
- Never alter PPE to make it fit: no extra holes in harness straps, no trimmed hard hats.''',
        questions=[
            q('OSHA says required PPE on a construction job must:', ['Be one size for everybody', 'Properly fit each worker who wears it', 'Only fit the supervisor', 'Be bought by the worker'], 1, '1926.95(c), in force since January 13, 2025.'),
            q('The only harness on the truck is too big for you. You should:', ['Wear it and be careful', 'Punch new holes in the straps', 'Stop and tell the office you need one that fits', 'Wear it over a thick coat'], 2, 'A loose harness can let you slip out in a fall.'),
            q('How do you check that PPE fits before the job?', ['Look at the label only', 'Put it on and bend, reach and climb in it', 'Ask a coworker your size', 'You find out while working'], 1, 'Try it with the movements you will really make.'),
        ]),
    'Hazard communication (chemicals and SDS)': dict(
        replace=[('- Every chemical we use has a label and a Safety Data Sheet (SDS). The SDS binder or app is in [Owner: where].',
                  '- Every hazardous chemical we use has a label and a Safety Data Sheet (SDS). Ask your supervisor or the office to see one. You must be able to see it during your shift, without delay.')],
        more='''## The updated label rules
- OSHA updated this rule in 2024 to match the newest international system. Makers are changing labels and Safety Data Sheets in stages, so for a while you may see old and new versions of the same product.
- What changes for you: some products get a new hazard class or clearer warnings, and very small containers may carry a short label with the full one on the outer box. Read the label again, even on a product you've used for years.
- The company updates its labels, its written plan and your training for any newly identified hazards by November 20, 2026 for single substances and by May 19, 2028 for mixtures, which is most of what we use.
- You get trained again whenever a new kind of chemical hazard comes to your job, not just once a year.
## On shared commercial sites
- Other companies' chemicals can hurt you too. Before work starts, the companies on site share what hazardous products they're using, where the Safety Data Sheets are, and how to protect yourself.''',
        questions=[
            q('When may you see the SDS for a product you work with?', ['Only after an accident', 'Any time during your shift, without delay', 'Once a year', 'Only if you buy the product'], 1, '1910.1200(g)(8).'),
            q('A new kind of chemical hazard comes to your job. You need:', ['Nothing until next year', 'Training on it before you work with it', 'Only gloves', 'The homeowner\'s permission'], 1, '1910.1200(h): training at first assignment and for each new hazard.'),
            q('A pictogram on a label (a red diamond with a symbol) tells you:', ['The price range', 'What kind of hazard the product has', 'Where it was made', 'How to recycle it'], 1, 'For example, a flame means it can catch fire.'),
            q('A painter from another company is spraying solvent coatings near you. You should:', ['Ignore it, it is not our product', 'Ask your supervisor what it is and how to protect yourself', 'Open the can and smell it', 'Turn on a heater'], 1, 'Companies on a shared site must share chemical information.'),
        ]),
    'Ladders and stairways': dict(
        fields=dict(hands_on=True),
        more='''## Why there is a hands-on check
- OSHA says a competent person must train you to recognize ladder and stairway hazards and what to do about them (1926.1060). After you pass the test, that person watches you pick, inspect, set up and climb a ladder, then signs.
- The training covers fall hazards, setting up and caring for ladders, how much they hold, and OSHA's ladder rules. You get trained again if it looks like you need it.'''),
    'Confined spaces': dict(
        fields=dict(hands_on=True),
        more='''## What this training does and does not do
- This lesson teaches you to recognize a confined space and stay out of trouble. It does NOT clear you to enter a permit-required space.
- To enter, stand attendant, or supervise an entry, you need the "Permit-required confined space entry" training, hands-on practice for your role, and a signed permit for that entry.
- After the test, the trainer talks through a real space with you and signs with their name and the date. OSHA requires that record, and the company keeps it for as long as you work here (1926.1207(d)).''',
        questions=[
            q('You passed this lesson. May you enter a permit-required confined space?', ['Yes, right away', 'No, not without the entry training, practice for your role and a signed permit', 'Yes, if you hold your breath', 'Yes, if it is under 10 minutes'], 1, 'This lesson is for recognizing spaces only.'),
        ]),
    'First aid, CPR and bloodborne pathogens': dict(
        fields=dict(renew_months=12),
        more='''## Yearly bloodborne refresher
- If the company names you as a first aid provider, you do this bloodborne part again every year, even though a first aid and CPR card usually lasts 2 years. North Carolina applies the bloodborne pathogens rule (1910.1030) to construction, and we use the same standard on every job.
- The main diseases are hepatitis B, hepatitis C and HIV. They spread when infected blood gets into a cut, your eyes, nose or mouth, or through a needle or sharp object.
- Never pick up needles or broken glass by hand. Use tongs or a dustpan and a hard container.
- The hepatitis B vaccine is offered free to named first aid providers. If you're exposed: wash or flush right away, tell the office the same day, and get a confidential medical check at no cost to you.''',
        questions=[
            q('Named first aid providers repeat the bloodborne training:', ['Never', 'Every year', 'Every 10 years', 'Only after an accident'], 1, '1910.1030(g)(2): at least yearly.'),
            q('You find a used needle in a wall you are opening. You:', ['Pick it up with your fingers', 'Use tongs or pliers and a hard container, never your hand', 'Put it in your pocket', 'Sweep it into a trash bag'], 1, 'Sharps can carry hepatitis and HIV.'),
        ]),
    # ---- other content brought in line, and questions on topics the rules name ----
    'Scaffolds': dict(questions=[
        q('People are walking below your scaffold. You need:', ['A louder voice', 'Toe boards, screens or a barricaded area below', 'Nothing', 'A lookout at lunch only'], 1, '1926.451(h): falling object protection.'),
        q('How much material can you stack on a scaffold platform?', ['As much as fits', 'Never more than the load it was set up for, counting people and tools', 'Up to the top rail', 'Only bricks'], 1, 'Workers must know the maximum intended load (1926.454(a)(4)).'),
    ]),
    'Lockout/tagout (hazardous energy)': dict(questions=[
        q('Before you shut equipment down to work on it, tell:', ['Nobody', 'Everyone who uses it or could be affected', 'Only the office', 'Only your helper'], 1, 'So nobody turns it back on.'),
        q('A water heater has power, gas and water. You lock out:', ['Only the power', 'Every energy source that could hurt you', 'Only the gas', 'Whichever is closest'], 1, 'Every source, every time.'),
    ]),
    'Silica and dust': dict(questions=[
        q('Who checks that the silica plan is being followed on the job?', ['The homeowner', 'The competent person named in the plan', 'Nobody', 'The tool store'], 1, '1926.1153(g)(4).'),
        q('A coworker is cutting concrete with controls that are not working. You:', ['Stay and watch', 'Stop the work, stay out of the dust and tell your supervisor', 'Turn your back', 'Blow the dust away'], 1, 'Dust you can see is far too much silica.'),
    ]),
    'Lead-safe work practices (EPA RRP)': dict(questions=[
        q('Before work starts on a pre-1978 home, the owner gets:', ['A discount', 'EPA\'s "Renovate Right" pamphlet', 'A respirator', 'Nothing'], 1, 'EPA RRP rule.'),
    ]),
    'Respiratory protection': dict(
        replace=[('- Change cartridges on schedule or when you smell or taste the chemical. Change particle filters when breathing gets hard.',
                  '- Change cartridges on the schedule the office gives you. Don\'t wait until you smell the chemical: some have no smell. If you do smell or taste it, leave right away. Change particle filters when breathing gets hard.')],
        questions=[
            q('When do you change vapor cartridges?', ['Only when you smell the chemical', 'On the schedule for that chemical and job', 'Once a year', 'Never'], 1, 'Smell is not a safe warning (1910.134(d)(3)(iii)).'),
            q('Your respirator strap is torn. You:', ['Tie a knot in it', 'Don\'t use it until it is repaired or replaced', 'Hold it on with your hand', 'Use tape'], 1, 'Inspect before every use.'),
        ]),
    'Heat and cold stress': dict(questions=[
        q('Your first day back in July after two weeks off, you should:', ['Work a full day at full speed', 'Build up over several days, starting with a short time in the heat', 'Skip water', 'Wear extra layers'], 1, 'About 20% of a normal day first, then add 20% a day.'),
        q('A coworker is dizzy and sweating heavily. You:', ['Send them to the truck alone', 'Move them to a cool place, give water, and stay with them', 'Tell them to finish first', 'Give them an energy drink'], 1, 'Heat exhaustion can turn into heat stroke.'),
    ]),
    'Fire prevention and hot work': dict(
        replace=[('- Keep a fire watch during hot work and for at least an hour after you stop (NFPA 51B; OSHA\'s floor is 30 minutes). Fires often start inside walls and smolder.',
                  '- Keep a fire watch during hot work and for at least an hour after you stop (NFPA 51B). Fires often start inside walls and smolder.'),
                 ('keep a fire watch during the work and for at least 30 minutes after (NFPA 51B). Check again later.',
                  'keep a fire watch during the work and for at least an hour after (NFPA 51B). Check again later.')],
        qreplace=[('1 hour (OSHA minimum 30 minutes)', '1 hour')],
        questions=[
            q('You find a fire too big for one extinguisher. You:', ['Keep fighting it', 'Get everyone out, close doors behind you, and call 911', 'Go look for water', 'Open the windows'], 1, 'Only fight small fires with a clear exit behind you.'),
            q('Combustible materials near hot work should be moved about how far away?', ['3 feet', '35 feet, or covered with fire blankets', '10 inches', 'They can stay'], 1, 'NFPA 51B\'s 35-foot rule.'),
            q('When do you fuel a gas saw?', ['While it runs', 'Outside, with the engine off and cool', 'Next to a heater', 'Inside a closet'], 1, 'Vapors catch fire easily.'),
        ]),
    'Aerial lifts (boom lifts)': dict(questions=[
        q('You notice a hydraulic leak on the lift during your check. You:', ['Use it for short jobs only', 'Take it out of service and report it', 'Wipe it off and go', 'Park it on a slope'], 1, 'Defects are fixed before use.'),
    ]),
    'Forklifts and telehandlers': dict(questions=[
        q('The horn does not work in your pre-shift check. You:', ['Drive and shout', 'Take the forklift out of service and report it', 'Use it only outdoors', 'Fix it next week'], 1, '1910.178(q): defects come out of service.'),
    ]),
    'Plumbing': dict(replace=[('fire watch for 30 minutes after', 'fire watch for at least an hour after')]),
    'HVAC': dict(replace=[('fire watch for 30 minutes.', 'fire watch for at least an hour.')]),
    'Welding, cutting and brazing': dict(
        replace=[('Fire watch during work and 30 minutes after.', 'Fire watch during work and for at least an hour after.')],
        questions=[
            q('Someone is working next to you while you arc weld. You:', ['Tell them to look away', 'Put up a welding screen and make sure they are protected', 'Weld faster', 'Do nothing'], 1, 'Arc flash burns eyes in seconds.'),
            q('Before cutting a used drum or tank:', ['Just cut it', 'It must be cleaned and made safe first', 'Fill it with oxygen', 'Paint it'], 1, 'Leftover vapors can explode.'),
        ]),
    'Drywall and finishing': dict(questions=[
        q('The SDS says your joint compound contains silica. When you sand:', ['Use a fan to blow it away', 'Use a vacuum sander or wet sanding, and the right respirator', 'Sand dry with no mask', 'Hold your breath'], 1, 'Control the dust at the source.'),
    ]),
    'Mental health and suicide prevention': dict(replace=[
        ('\n- [Owner: list any employee assistance program, health plan line or local resource here.]', '')]),
}

C = 'commercial'
NEW = [
    dict(title='Commercial jobsite orientation', category=C, osha_ref='29 CFR 1926.16, 1926.20, 1926.21; OSHA multi-employer policy CPL 2-0.124',
         description='How big shared jobsites work: site rules, who is in charge of safety, and what to do about another company\'s hazard. For crew and subs.',
         renew_months=12, required_for_all=True, hands_on=False,
         links=['r:commercial_multi', 'r:digest'],
         lesson='''## Before your first day on a site
- Most commercial sites have their own orientation, run by the general contractor. Do it, sign in, and wear the site sticker or badge. This lesson does not replace it.
- Know three names: our person in charge, the general contractor's superintendent, and the site safety contact. If you don't know who they are, ask before you start.
- Basic gear on every commercial site: hard hat, safety glasses, high-visibility vest, work boots with a safety toe, and gloves for the task. The site can require more, never less.
## Who is responsible
- Several companies share the site, and OSHA can hold more than one of them responsible for the same hazard: the company that created it, the one whose workers are exposed to it, the one hired to fix it, and the one that controls the site.
- That means "it isn't ours" is not an answer. If our crew is exposed to another company's hazard, we have to act: stay away from it, tell the superintendent, and call the office.
- Never use, change or remove another company's scaffold, guardrail, floor cover, lock or tag. If you must move a guardrail or cover to do your work, get permission, protect the opening while it's off, and put it right back.
## Subcontractors
- Subs train and supervise their own workers and follow the site's rules and OSHA's rules. Passing this lesson shows you know how our sites run. It doesn't replace your own company's training.
## Every day
- Go to the morning safety talk. Walk your area first: openings, overhead work, moving equipment, power lines, cords and exits.
- Stay on marked walkways. Stay out of taped-off areas: red tape means danger, do not enter; yellow means caution, know the hazard before you go in.
- Falls: 6 feet or more needs protection. Watch for floor covers and never step on one that isn't secured and marked.
- Permits: hot work, confined spaces, digging, and energized electrical work usually need a site permit. No permit, no work.
- Deliveries and cranes: never walk under a load, and stay out of the swing area.
- Clean up as you go. Exits, stairs, panels and extinguishers stay clear.
## In an emergency
- Learn the alarm, the exits, the meeting place and the site address on day one. Call 911 first, then the superintendent and the office.
- At the meeting place, get counted. Never go back in for tools.
## Speaking up
- Anyone can stop unsafe work. You have the right to training in a language you understand, and nobody can punish you for raising a hazard.''',
         questions=[
             q('You finished this lesson. On a new commercial site you still need:', ['Nothing else', 'The site\'s own orientation and sign-in', 'Only a parking pass', 'A note from the homeowner'], 1, 'Every site has its own rules.'),
             q('Another company left a floor opening uncovered where our crew walks. You:', ['Ignore it, it is not ours', 'Keep everyone away, tell the superintendent and call the office', 'Jump over it', 'Take a photo and keep working next to it'], 1, 'OSHA can hold the company whose workers are exposed responsible too.'),
             q('Which companies can OSHA hold responsible for one hazard?', ['Only the one that created it', 'The one that created it, exposes workers to it, should fix it, or controls the site', 'Only the general contractor', 'None on shared sites'], 1, 'OSHA\'s multi-employer policy, CPL 2-0.124.'),
             q('You need to take down a guardrail to bring in material. You:', ['Take it down and leave it', 'Get permission, protect the opening while it is off, and put it right back', 'Cut it', 'Wait until nobody is looking'], 1, 'Someone else depends on that guardrail.'),
             q('Red barricade tape means:', ['Shortcut', 'Danger, do not enter', 'Wet paint', 'Break area'], 1, 'Yellow means caution. Red means stay out.'),
             q('The hot work permit is not ready. You:', ['Start anyway', 'Wait: no permit, no work', 'Weld quickly', 'Sign it yourself'], 1, 'Permits make sure the hazards were checked.'),
             q('Who trains a subcontractor\'s workers?', ['Nobody', 'The subcontractor, who also follows the site\'s rules', 'The homeowner', 'OSHA'], 1, 'Every employer trains its own workers (1926.21).'),
             q('The site alarm sounds. You:', ['Finish your cut', 'Go to the meeting place and get counted', 'Go get your tools', 'Hide in the truck'], 1, 'A headcount shows if someone is still inside.'),
             q('A safety talk is given only in English and you don\'t understand it. You:', ['Nod and go to work', 'Say so: you have a right to training you understand', 'Leave the site', 'Guess'], 1, 'OSHA requires training in a language and words workers understand.'),
             q('On commercial sites, fall protection is required at:', ['6 feet or more', '20 feet or more', 'Only on roofs', 'Only for subs'], 0, '1926.501. Scaffolds and steel erection have their own heights.'),
         ]),
    dict(title='Site supervisor and competent person duties', category=C, osha_ref='29 CFR 1926.20(b), 1926.21(b), 1926.32(f) and (m); 29 CFR 1904',
         description='For leads and supervisors: daily inspections, fixing hazards, training your crew, reporting injuries, and working with OSHA inspectors.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['r:outreach', 'r:commercial_multi', 'r:smallbiz'],
         lesson='''## What a competent person is
- OSHA's definition has two halves: someone who can see existing and predictable hazards, AND who has the authority to fix them right away (1926.32(f)). Knowing without authority doesn't count. Neither does authority without knowing.
- A qualified person is different: someone who has shown, by a degree, certificate or long experience, that they can solve problems in that subject (1926.32(m)).
- You're competent for specific things. Being the competent person for ladders doesn't make you one for trenches. The office names you in writing for each kind of work.
## Where OSHA asks for one
- Fall protection training, scaffolds, trenches, ladders training, silica, demolition surveys, confined space evaluation, cranes and rigging inspections, and more. If the work needs one and none is on site, the work waits.
## Your daily job
- Inspect the site, materials and equipment often and regularly (1926.20(b)(2)). Do it before work starts and again when conditions change: rain, wind, new trades, new equipment.
- Take unsafe tools and machines out of service: tag them, lock them, or get them off the site.
- Fix hazards in this order: remove it, replace it, guard it, change how the work is done, then PPE last.
- Write it down: what you looked at, what you found, what you fixed, and when. If it isn't written down, you can't show it was done.
## Training your crew
- Every worker must be taught to recognize and avoid the hazards of their job (1926.21(b)(2)). Check in the app that each person is current before you give them a task.
- Train in a language and words they understand. Ask them to show you, not just nod.
- Sign off on hands-on skills only after you watched the person do it safely. Your name goes on the record.
- Retrain when someone works unsafely, the job changes, or new equipment shows up.
- Hold a short safety talk at least weekly, and before any new or risky task.
## When someone is hurt
- Get help first: 911, first aid, make the area safe. Then call the office at once.
- The company must report a death within 8 hours, and a hospital admission, amputation or lost eye within 24 hours. In the Carolinas that goes to SC OSHA or NC OSH.
- Don't move or clean up anything after a serious injury, except to help people or prevent more harm. Take photos and get names of witnesses.
- Recordable injuries go on the company's log within 7 calendar days, if the company has to keep one. Tell the office about everything and let them decide.
## If an OSHA inspector comes
- Be polite, ask to see their credentials, and call the office right away. Ask them to wait for the company's person if they can.
- Walk with them, take the same photos and notes they do, and fix what you can on the spot.
- Tell the truth. Never hide a hazard, change a record or guess. Workers may talk to the inspector in private, and nobody can punish them for it.
## Shared sites
- You look out for our crew even when another company made the hazard. Get people clear, tell the superintendent, and follow up in writing.''',
         questions=[
             q('A competent person must be able to spot hazards AND:', ['Have a college degree', 'Have the authority to fix them right away', 'Be the owner', 'Work alone'], 1, '1926.32(f): both halves.'),
             q('You are the competent person for ladders. Does that cover a 7-foot trench?', ['Yes', 'No, that takes someone trained for trenches', 'Only when dry', 'Only for one day'], 1, 'Competent is specific to the work.'),
             q('How often must the site be inspected?', ['Once a year', 'Often and regularly, by a competent person', 'Only after an accident', 'Never on small jobs'], 1, '1926.20(b)(2).'),
             q('What is the best first choice to control a hazard?', ['Give out PPE', 'Remove the hazard', 'Put up a sign', 'Tell people to be careful'], 1, 'PPE is last.'),
             q('You find a saw with a broken guard. You:', ['Let the best worker use it', 'Tag it or lock it out, or take it off the site', 'Leave it for the next shift', 'Tape the guard'], 1, '1926.20(b)(3).'),
             q('A worker says "yes" to everything but looks unsure. You:', ['Move on', 'Ask them to show you, and explain it in their language', 'Sign them off', 'Send them up first'], 1, 'Training only counts if they understand it.'),
             q('When may you sign off a hands-on skill?', ['When the test is passed', 'After you watched the person do it safely', 'When they ask', 'At the end of the year'], 1, 'Your name says you saw it.'),
             q('A worker is admitted to the hospital after a fall. The company must report it within:', ['24 hours', '7 days', '30 days', 'No report needed'], 0, 'A death: 8 hours. Hospital admission, amputation or eye loss: 24 hours.'),
             q('An OSHA inspector arrives. First:', ['Tell them to leave', 'Be polite, ask for credentials and call the office', 'Send the crew home', 'Clean up the paperwork'], 1, 'Honest and calm.'),
             q('After a serious injury, the scene should be:', ['Cleaned right away', 'Left as it is, except to help people or prevent more harm', 'Photographed only by the news', 'Used for training'], 1, 'The cause has to be understood.'),
             q('Heavy rain fell overnight. Before work starts, you:', ['Start as usual', 'Inspect again, because conditions changed', 'Wait a week', 'Ask the newest worker to check'], 1, 'Reinspect when conditions change.'),
         ]),
    dict(title='Trenching competent person', category=C, osha_ref='29 CFR 1926.650 to 1926.652 and Appendices A and B',
         description='For the person in charge of a trench: soil testing, choosing protection, daily inspections and pulling people out. Take Excavation and trenching first.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['trenching', 'soil', 'trench1', 'trench2', 'r:trench_book', 'r:trench'],
         lesson='''## Your job
- You can spot trench hazards and you have the authority to stop work and get everyone out at once. If you can't do both, you're not the competent person.
- South Carolina expects the competent person to have specific training in three things: soils analysis, protective systems, and what the excavation standard requires. This lesson covers them, and a hands-on check with real soil finishes it. For regular or deep trench work, also take a full competent person class.
## Classify the soil
- Do at least one visual test and at least one manual test for every trench (Appendix A). If you don't test, treat it as Type C.
- Visual: look for cracks, layers, water seeping, soil that was dug before, and vibration from traffic or machines.
- Thumb test on a fresh, undisturbed chunk: Type A dents only with great effort, Type B dents but doesn't go deep easily, Type C lets your thumb go in several inches with light effort.
- Pocket penetrometer (tons per square foot): Type A is 1.5 or more, Type B is between 0.5 and 1.5, Type C is 0.5 or less.
- Other manual tests: roll a thread of soil to check for clay, and see whether a dry piece crumbles.
- It can't be Type A if it's cracked, was dug before, or gets vibration from traffic or pile driving. Around existing utilities, soil was dug before, so plan on Type B or C.
- Soil under water, or with water freely seeping, is Type C. When conditions change, classify again.
- With layers, go by the weakest one, unless a weaker layer lies under a stronger one and you treat each correctly. When in doubt, call it Type C.
## Choose the protection
- 5 feet or deeper: protection is required unless it's all stable rock. Under 5 feet: only skip it if you examined the ground and see no sign of a possible cave-in.
- Sloping (run to rise): Type A 3/4 to 1, Type B 1 to 1, Type C 1-1/2 to 1. You can't bench Type C.
- Trench boxes and shoring: use them within the maker's tabulated data, and keep that data on site while you're building the protection.
- When the sides above a box are sloped, the box must reach at least 18 inches above the bottom of the slope. You may dig up to 2 feet below the box only if it's rated for the full depth and no soil is coming in from behind or under it.
- Nobody stays in a box while it's being put in, taken out or moved up and down.
- Install shoring from the top down. Take it out from the bottom up.
- Deeper than 20 feet: a registered professional engineer designs the protection.
## Inspect
- Before the shift, as needed during the shift, and after every rain or other change. Write it down.
- Look for cracks along the edge, bulging walls, chunks falling, water, soil piles closer than 2 feet, damaged shoring, and heavy equipment or traffic near the edge.
- Check buildings, poles, walls and sidewalks nearby. If the trench could undermine them, they need support, and a professional engineer may have to approve it.
- A ladder, ramp or stairs within 25 feet of every worker once it's 4 feet deep.
- Test the air when it's deeper than 4 feet and bad air is possible: sewers, landfills, fuel, engine exhaust.
- Utilities: 811 called and marks in place, lines found by hand digging, and exposed lines supported.
## Pull people out
- Any sign of a possible cave-in, failed protection, bad air or water you can't control: everyone out right away. Nobody goes back until you've fixed it and inspected again.
- If someone is buried: call 911, keep others out, shut off machines, and never dig with the excavator bucket.''',
         questions=[
             q('What tests are required to classify soil?', ['None if it looks good', 'At least one visual and one manual test', 'Only a lab test', 'Ask the operator'], 1, 'Appendix A to Subpart P.'),
             q('Your pocket penetrometer reads 0.4 tons per square foot. The soil is:', ['Type A', 'Type B', 'Type C', 'Stable rock'], 2, 'Type C is 0.5 or less.'),
             q('Stiff clay reads 2.0, but trucks shake the ground all day. It can\'t be:', ['Type A', 'Type B', 'Type C', 'Any type'], 0, 'Vibration rules out Type A.'),
             q('Digging next to an old water line, you should expect:', ['Type A soil', 'Soil that was dug before, so not Type A', 'Solid rock', 'No need to test'], 1, 'Previously disturbed soil can never be Type A.'),
             q('The steepest slope allowed for Type C soil is:', ['Straight up', '3/4 to 1', '1 to 1', '1-1/2 to 1'], 3, 'About 34 degrees.'),
             q('A trench box is used under sloped sides. How far must it extend above the bottom of the slope?', ['It can be flush', 'At least 18 inches', '5 feet', '2 inches'], 1, '1926.652(g)(2) and Appendix B.'),
             q('May workers stay in the box while it is being lifted out?', ['Yes', 'No', 'Only one', 'If they hold the ladder'], 1, '1926.652(g)(1)(iv).'),
             q('Shoring is removed:', ['From the top down', 'From the bottom up', 'All at once', 'By pulling with a truck'], 1, 'Slowly, so a failure shows before anyone is exposed.'),
             q('When must you inspect the trench?', ['Once at the start of the job', 'Before each shift, as needed during it, and after rain or other changes', 'Every Friday', 'Only if someone asks'], 1, '1926.651(k)(1).'),
             q('You see a new crack along the edge while two people are inside. You:', ['Watch it for an hour', 'Get everyone out now', 'Fill it with dirt', 'Add more spoil'], 1, '1926.651(k)(2): out until it is made safe.'),
             q('A trench needs a ladder, ramp or stairs once it is:', ['4 feet deep', '8 feet deep', '10 feet deep', '20 feet deep'], 0, 'Within 25 feet of every worker.'),
             q('The maker\'s tabulated data for the trench box should be:', ['At the office', 'On site while the protection is being built', 'Thrown away', 'Memorized'], 1, '1926.652(c)(2).'),
             q('The trench is 22 feet deep. Who designs the protection?', ['You', 'A registered professional engineer', 'The operator', 'The box rental store driver'], 1, 'Over 20 feet.'),
         ]),
    dict(title='Scaffold building and inspection', category=C, osha_ref='29 CFR 1926.451, 1926.452, 1926.454(b)',
         description='For people who put up, move, take down or inspect scaffolds. Take Scaffolds first.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['fixed_scaffolds', 'scaffold_collapse', 'r:scaffold_guide'],
         lesson='''## Who may do this
- Scaffolds are put up, moved, changed and taken down only under the supervision of a competent person who is qualified for it, and only by workers that person picked and trained (1926.451(f)(7)).
- OSHA requires training by a competent person for anyone who builds, takes down, moves, repairs or inspects scaffolds (1926.454(b)): the hazards, the right procedures for that type of scaffold, how it's designed, how much it holds and how it will be used.
- Using a scaffold and building one are two different trainings.
## Plan it
- What load will it hold? Every part must hold its own weight plus 4 times the most you'll put on it. Ropes for hanging scaffolds must hold 6 times.
- Frame scaffolds over 125 feet tall, and other special ones, need a design by a registered professional engineer.
- Check for power lines before you start: 10 feet or more from lines up to 50 kV. Count the length of the poles and frames you carry.
- Use parts from the same maker. Mix parts only if they fit without force and the competent person says it's still strong.
- Inspect every part first. Bent frames, cracked welds, heavy rust, split planks: cut them up or tag them out.
## Build it
- Base plates on every leg, on mudsills or other firm footing. No blocks, bricks or buckets.
- Level and plumb the first level before you go up. Check it again at each lift. Install cross braces as you go.
- Tie, guy or brace it once the height passes 4 times the base width. Put the first tie at the closest spot to that height, then repeat up and down every 20 feet for scaffolds 3 feet wide or less, or every 26 feet for wider ones, and at each end and every 30 feet along the length.
- Plank fully. Gaps no wider than 1 inch. Platforms at least 18 inches wide. The front edge no more than 14 inches from the work, or 18 inches for plastering and lathing.
- Planks go past the support at least 6 inches unless they're cleated or hooked. For planks 10 feet or shorter, no more than 12 inches past. Where planks overlap, at least 12 inches, and only over a support.
- Pin the frames together where they could lift apart.
- Hang ladders or access as soon as the level allows, so builders aren't climbing braces.
- Guardrails: top rail 38 to 45 inches, midrail about halfway, toe boards at least 3-1/2 inches tall where people are below.
## Protecting the builders
- The competent person decides whether fall protection is possible and safe for each step of putting it up and taking it down (1926.451(g)(2)). If it is, use it.
- Keep others out from under it. Lower parts by hand or by rope. Never throw them.
- Take it down in reverse order. Never remove ties or braces before the level above them is down.
## Inspect it
- A competent person checks it before each shift and after anything that could weaken it: a storm, a bump, a change (1926.451(f)(3)).
- Look at footing, plumb, braces, pins, ties, planks, guardrails, access, loads and power lines.
- A tag at the ladder helps: green for ready, yellow for special rules, red for don't use. OSHA doesn't require tags, but many sites do. Nobody uses a scaffold that isn't finished or inspected.
- Damaged or weakened parts are fixed, replaced or braced right away, or the scaffold comes out of use.''',
         questions=[
             q('Who may put up or change a scaffold?', ['Anyone who needs it', 'Trained workers picked by a competent person, under that person\'s supervision', 'Only the owner', 'The delivery driver'], 1, '1926.451(f)(7).'),
             q('You are trained to use scaffolds. May you build one?', ['Yes', 'No, building takes its own training', 'Only frames', 'Only under 20 feet'], 1, '1926.454(b).'),
             q('Each part must hold its own weight plus:', ['The same load once', 'Twice the load', '4 times the most you will put on it', '10 times the load'], 2, '1926.451(a)(1).'),
             q('A frame scaffold must be tied or braced once its height is more than:', ['2 times its base width', '4 times its base width', '10 times its base width', 'It never needs ties'], 1, '1926.451(c)(1).'),
             q('On a scaffold 5 feet wide, ties repeat up and down at least every:', ['26 feet', '50 feet', '100 feet', 'Only at the top'], 0, 'Every 20 feet if it is 3 feet wide or less, 26 feet if wider.'),
             q('Two planks overlap on a platform. The overlap must be:', ['2 inches anywhere', 'At least 12 inches and over a support', 'Taped', 'Between supports'], 1, '1926.451(b)(7).'),
             q('A frame from another maker only goes on if you hit it with a hammer. You:', ['Hit it harder', 'Don\'t use it: parts must fit without force', 'Bend it', 'Use wire'], 1, '1926.451(b)(10).'),
             q('Who decides about fall protection for the people building the scaffold?', ['Nobody', 'The competent person', 'The homeowner', 'The newest worker'], 1, '1926.451(g)(2).'),
             q('Taking the scaffold down, when do you remove a tie?', ['First, to save time', 'Only after the levels above it are down', 'Any time', 'The day before'], 1, 'Ties keep it from falling over.'),
             q('A truck bumps the scaffold at noon. You:', ['Keep working', 'Stop using it until a competent person inspects it', 'Push it back', 'Check it tomorrow'], 1, '1926.451(f)(3).'),
             q('Base plates should sit on:', ['Loose bricks', 'Mudsills or other firm footing', 'Buckets', 'A pallet'], 1, '1926.451(c)(2).'),
         ]),
    dict(title='Structural steel erection', category=C, osha_ref='29 CFR 1926 Subpart R (1926.750 to 1926.761)',
         description='Setting columns, beams, joists and decking: fall protection, connecting, stability and hoisting. Must be finished in person with a qualified person.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['crane_super', 'truck_crane', 'leading_edge', 'r:steel_std', 'r:steel_falls'],
         lesson='''## Who may do this
- A qualified person must train you in fall hazards before you work on steel (1926.761). Connectors, people working in a controlled decking zone, and people rigging multiple lifts each need extra training.
- This lesson is the classroom part. You may not set steel until the qualified person has trained you on site and signed.
## Before steel goes up
- The general contractor must tell us in writing that the concrete in the footings and walls is strong enough: at least 75% of its design strength, or enough to hold the steel. No written notice, no steel (1926.752).
- The site needs firm, drained, graded access and laydown areas, and a plan for hoisting over other workers.
- Columns are anchored with at least 4 anchor rods. Anchor rods can't be repaired or changed in the field without the engineer's approval.
## Fall protection heights
- Steel erection has its own numbers. Everyone needs fall protection when they're more than 15 feet above a lower level.
- Connectors: always protected above two stories or 30 feet, whichever is less. Between 15 and 30 feet they must have gear on and be able to tie off.
- Controlled decking zone: only for the leading edge of decking between 15 and 30 feet, no more than 90 by 90 feet, marked with control lines, and only trained leading-edge workers inside. No more than 3,000 square feet of deck left unattached.
- Our rule is stricter: tie off at 6 feet or more whenever there's an anchor that can hold you. Many general contractors require it too.
- Perimeter safety cables go up as soon as the decking is in. Leave them for the next trade only if the general contractor accepts them.
## Connecting
- Don't release the hoist line until each end of a beam has at least two bolts per connection, wrench-tight, or an equal connection the engineer approved.
- Steel joists: attach them as the plans say, with bridging in place, before you put any load on them. Never set bundles of deck on joists that aren't fully attached and bridged.
- Never walk under a load or let one pass over you. Use tag lines.
- Keep columns and frames plumbed and guyed until a competent person says they're stable.
## Decking and openings
- Lay deck tight and attach it as you go. Loose sheets blow off in wind.
- Decked-over holes stay covered until the trade that needs the hole is ready to use it. Covers hold twice the load, are secured, and are marked HOLE or COVER.
- Shear studs and other trip hazards go on after the deck is in place as a working surface.
## Hoisting
- A competent person inspects the crane before each shift. A qualified rigger inspects the rigging before each shift.
- Multiple lift rigging: no more than 5 pieces, only beams or similar members, rigged from the top down at least 7 feet apart, and only with trained people and approved gear.
- Wet, icy or oily steel, high wind, or lightning: get off the steel.''',
         questions=[
             q('Who must train steel erection workers in fall hazards?', ['Any coworker', 'A qualified person', 'Nobody', 'The steel supplier\'s driver'], 1, '1926.761(a).'),
             q('Before setting columns, what must the general contractor give us?', ['Lunch', 'Written notice that the concrete is strong enough', 'A verbal okay', 'A crane'], 1, '1926.752(a).'),
             q('In OSHA\'s steel erection rule, workers in general need fall protection when they are more than:', ['6 feet up', '15 feet up', '40 feet up', '100 feet up'], 1, '1926.760(a)(1). Our own rule is to tie off at 6 feet where there is an anchor.'),
             q('A connector must be protected from falls above:', ['30 feet or two stories, whichever is less', '50 feet', '100 feet', 'Never'], 0, '1926.760(b)(1).'),
             q('How many anchor rods does a column need at least?', ['1', '2', '4', '10'], 2, '1926.755(a)(1).'),
             q('When can the hoist line be released from a beam?', ['When it touches the column', 'After at least two bolts per connection are in and wrench-tight', 'After one bolt', 'When the operator is ready'], 1, '1926.756(a)(1).'),
             q('Who may enter a controlled decking zone?', ['Anyone with a hard hat', 'Only trained leading-edge workers', 'Delivery drivers', 'Everyone at lunch'], 1, '1926.760(c)(2).'),
             q('May you set a bundle of deck on joists that are not bridged and attached yet?', ['Yes', 'No', 'If it is light', 'If nobody is below'], 1, 'Joists can roll or collapse.'),
             q('An anchor rod is bent. You:', ['Heat it and bend it back', 'Stop: it can\'t be repaired without the engineer\'s approval', 'Cut it off', 'Use three rods'], 1, '1926.755(b).'),
             q('In a multiple lift, the most pieces allowed is:', ['5', '10', '20', 'As many as fit'], 0, '1926.753(e)(1).'),
             q('You passed this test. May you start setting steel?', ['Yes', 'No, not until a qualified person trains you on site and signs', 'Yes, below 15 feet', 'Yes, with a friend'], 1, 'This is the classroom part.'),
         ]),
    dict(title='Rigging and crane signals', category=C, osha_ref='29 CFR 1926.251, 1926.1400 to 1926.1442 (1926.1419, 1926.1425, 1926.1428)',
         description='For people who rig loads or signal a crane. The signal person must also pass a practical test with a qualified evaluator.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['truck_crane', 'swing_crane', 'crane_lines', 'crane_contact', 'r:cranes', 'r:signal_std'],
         lesson='''## Who may do this
- A signal person must be qualified before giving any signals. That takes a written or oral test AND a practical test, given by a qualified evaluator (1926.1428). The record must be on site and say which signals you're qualified for: hand, voice, radio or other.
- If our own qualified evaluator tests you, it's good only while you work for us. A card from an outside evaluator can go with you.
- A qualified rigger has the training, certificate or experience to solve rigging problems for that kind of load. A qualified rigger is needed for assembling cranes, and when workers are in the fall zone hooking, unhooking or guiding a load.
- This lesson is the study part. Passing it does not qualify you by itself.
## When a signal person is required
- When the operator can't see the full path of the load or where it lands, when the operator's view is blocked while traveling, or when the operator or the person handling the load says it's needed (1926.1419(a)).
## Giving signals
- One person signals at a time. Agree on the signals before the lift, and test the radios on site.
- Give directions from the operator's point of view, not yours.
- Stay where you can see the load and the operator can see you. If contact is lost, the operator stops.
- Hoist: arm bent up, finger pointing up, small circles. Lower: arm down, finger pointing down, small circles.
- Stop: one arm straight out, palm down, swung back and forth. Emergency stop: both arms straight out, palms down, swung back and forth.
- Anyone can give the stop signal, and the operator must obey it.
- Radio: say function and direction, then distance and speed, then the function stop. Example: "Swing right 50 feet, 25 feet, 10 feet, swing stop."
## Know the load
- Know the weight before you lift: shipping papers, the plans, or a calculation. If you don't know it, don't lift it.
- Find the center of gravity and keep the hook right over it.
- Never go over the rated load of the sling, shackle, hook or crane. The weakest part sets the limit.
## Sling angles
- The flatter the sling, the harder it pulls. For two slings lifting 1,000 pounds: at 90 degrees, each carries 500 pounds. At 60 degrees, 577. At 45 degrees, 707. At 30 degrees, 1,000 each.
- Avoid angles under 30 degrees from level unless a qualified person planned it.
- Choker hitches hold less than straight ones. Read the tag.
## Inspect rigging
- A competent person inspects slings and hardware before use each day, and during use when needed. No readable tag, no use.
- Web slings: out of service for cuts, snags, burns, melted spots, broken stitching or knots.
- Wire rope: out for kinks, crushing, birdcaging, heavy rust, heat damage, or broken wires beyond the limit.
- Chain: out for stretched, bent, cracked or gouged links. Hooks: out if they're cracked, twisted or opened up.
- Protect slings from sharp edges with padding. Never tie knots or put bolts through links to shorten one.
## Working around the load
- Nobody walks or stands under a load. Only people needed to hook, unhook or guide it may be in the fall zone.
- Use tag lines. Keep hands out of pinch points and never ride a load.
- Lift it a few inches first, stop, and check that it's balanced.
- Power lines: if any part of the crane, line or load could get within 20 feet of a line up to 350 kV, stop until the required precautions are in place.''',
         questions=[
             q('What does it take to become a qualified signal person?', ['Watching a video', 'A written or oral test and a practical test by a qualified evaluator', 'Being the tallest', 'A driver\'s license'], 1, '1926.1428(c).'),
             q('The signal person\'s qualification record must:', ['Stay at home', 'Be available on site and say which signals they are qualified for', 'Be on the crane\'s hook', 'Not exist'], 1, '1926.1428(a)(3).'),
             q('A signal person is required when:', ['It is sunny', 'The operator can\'t see the load\'s path or where it lands', 'The load is wood', 'There is no radio'], 1, '1926.1419(a).'),
             q('The operator loses sight of the signal person. The operator must:', ['Keep going slowly', 'Stop until contact is back', 'Guess', 'Lower the load fast'], 1, '1926.1419(f).'),
             q('Both arms straight out, palms down, swinging back and forth means:', ['Hoist', 'Swing left', 'Emergency stop', 'Good job'], 2, 'One arm doing the same means stop.'),
             q('Arm down, finger pointing down, making small circles means:', ['Lower', 'Hoist', 'Stop', 'Swing'], 0, 'Finger up and small circles means hoist.'),
             q('You say "swing right." Whose right is it?', ['Yours', 'The operator\'s', 'The load\'s', 'The nearest worker\'s'], 1, '1926.1419: from the operator\'s point of view.'),
             q('Two slings lift 1,000 pounds at 30 degrees from level. Each sling carries about:', ['250 pounds', '500 pounds', '707 pounds', '1,000 pounds'], 3, 'Low angles multiply the load.'),
             q('A web sling has no readable tag. You:', ['Guess the capacity', 'Take it out of service', 'Use it for light loads', 'Write a new number on it'], 1, '1926.251: no tag, no use.'),
             q('You don\'t know what a load weighs. You:', ['Try it and see', 'Find out before lifting', 'Use two slings and go', 'Lift it fast'], 1, 'Know the weight, or don\'t lift.'),
             q('Who may be in the fall zone under a suspended load?', ['Anyone in a hard hat', 'Only people needed to hook, unhook, guide or connect it, never standing directly under it', 'The whole crew', 'Visitors'], 1, '1926.1425.'),
             q('Who can give a stop signal?', ['Only the signal person', 'Anyone', 'Only the superintendent', 'Only the operator'], 1, 'The operator must obey a stop from anyone.'),
         ]),
    dict(title='Permit-required confined space entry', category=C, osha_ref='29 CFR 1926 Subpart AA (1926.1201 to 1926.1213)',
         description='For entrants, attendants and entry supervisors in manholes, vaults, tanks and pits. Take Confined spaces first.',
         renew_months=12, required_for_all=False, hands_on=True,
         links=['cs_vent_fire', 'cs_paint_fire', 'r:confined_faq', 'r:sewer'],
         lesson='''## Before anyone goes near
- A competent person looks at every confined space on the job and decides which ones need a permit. Permit spaces get a danger sign or another clear warning.
- On shared sites, the general contractor shares what's known about the space, and companies plan their entries together so one crew doesn't put another in danger.
- We don't enter permit spaces without a written program, trained people, working gear and a rescue plan. If any is missing, we don't enter.
## The permit
- It lists the space, the reason, the date and time limit, who is entering, the attendant, the entry supervisor, the hazards, how they're controlled, the air test results, the rescue service, the way people talk to each other, and the gear.
- The entry supervisor signs it before entry. It's posted at the opening. It ends when the job or the time is done, or when something goes wrong. The company keeps it at least 1 year.
## Test the air
- In this order: oxygen, then flammable gas, then toxic gas. Test top, middle and bottom, because gases settle at different heights.
- Safe to enter: oxygen between 19.5% and 23.5%, flammable gas under 10% of its lower limit (LEL), and toxic gases under the limits on the permit.
- Keep testing the whole time people are inside. You have the right to watch the tests and see the results.
- Blow in fresh air with a fan from a clean place, away from exhaust. Never use oxygen to ventilate.
- Isolate the space: lock out power, and block or disconnect pipes that could let something in.
## Entrant
- Know the hazards and the signs of exposure: headache, dizziness, confusion, trouble breathing.
- Wear a chest or full-body harness with a retrieval line, unless the line would make things worse. Use your gear the way you were trained.
- Keep talking with the attendant. Get out right away if the attendant says so, an alarm sounds, you feel sick, or something isn't right.
## Attendant
- Stay outside the whole time until another attendant takes over. Know exactly who is inside at every moment.
- Watch the entrants and the area. Keep other people away. Do no other job that takes your attention.
- Order everyone out if you see a danger, someone acts strangely, or you can't do your job.
- Call for rescue at once. Use the retrieval line from outside. NEVER go in after someone.
## Entry supervisor
- Check that the tests are done, the gear is there, and rescue is ready and reachable. Then sign.
- Make sure conditions stay safe, send away anyone who isn't allowed, stop the entry and cancel the permit when it's done or when something changes.
## Rescue
- Plan it before entry. Calling 911 only works if you've checked that the service can come in time and has the gear and training for that space.
- For straight-down spaces deeper than 5 feet, a mechanical device such as a tripod and winch must be ready to pull people out.
- If our own people do rescue, they practice at least once every 12 months.
- Most people who die in confined spaces are trying to save someone.
## Training
- You're trained before your first entry, when your job changes, when there's a new hazard, and when you're not following the procedure. The record shows your name, the trainer's name and the dates.''',
         questions=[
             q('Who decides whether a space needs a permit?', ['The first person inside', 'A competent person', 'The homeowner', 'Nobody'], 1, '1926.1203(a).'),
             q('In what order do you test the air?', ['Oxygen, flammable gas, toxic gas', 'Toxic gas, oxygen, flammable gas', 'Flammable gas only', 'Any order'], 0, 'Low oxygen makes other readings wrong.'),
             q('The meter reads 18.5% oxygen. You:', ['Enter quickly', 'Don\'t enter: it must be at least 19.5%', 'Add pure oxygen', 'Send a smaller person'], 1, 'Safe range: 19.5% to 23.5%.'),
             q('How long is the air tested?', ['Once in the morning', 'Before entry and the whole time people are inside', 'Only after someone feels sick', 'Once a week'], 1, 'Conditions can change in minutes.'),
             q('You are the attendant. Your supervisor asks you to go get a tool. You:', ['Go quickly', 'Stay: you can\'t leave until another attendant takes over', 'Ask the entrant to watch', 'Leave the radio'], 1, '1926.1209(d).'),
             q('The person inside collapses. The attendant:', ['Climbs in to help', 'Calls for rescue and uses the retrieval line from outside', 'Waits to see', 'Turns off the fan'], 1, 'Most people who die are would-be rescuers.'),
             q('Who signs the permit before entry?', ['The entrant', 'The entry supervisor', 'The delivery driver', 'Nobody'], 1, '1926.1210.'),
             q('You are inside and feel dizzy. You:', ['Finish the job', 'Tell the attendant and get out right away', 'Sit down and rest', 'Take off your mask'], 1, '1926.1208: leave at the first sign.'),
             q('For a manhole 8 feet deep, you need:', ['A rope and two friends', 'A mechanical device ready to lift people out', 'Only a ladder', 'Nothing'], 1, 'Required for vertical spaces deeper than 5 feet.'),
             q('"We\'ll just call 911" is a rescue plan only if:', ['Your phone is charged', 'You checked they can get there in time with the right gear and training', 'It is daytime', 'The hospital is open'], 1, '1926.1211(a).'),
             q('The gas alarm goes off. The permit is:', ['Still good', 'Cancelled: everyone out until it is checked and a new permit is issued', 'Good for one more hour', 'Up to the entrant'], 1, 'Conditions changed.'),
             q('The training record must show:', ['Only your nickname', 'Your name, the trainer\'s name and the dates', 'Your pay', 'Nothing'], 1, '1926.1207(d).'),
         ]),
    dict(title='Lead in construction (yearly)', category=C, osha_ref='29 CFR 1926.62(l)',
         description='OSHA\'s own lead training, for sanding, scraping, torching, blasting or demolishing lead paint or lead materials. Repeats every year. Separate from EPA RRP.',
         renew_months=12, required_for_all=False, hands_on=True,
         links=['resp_types', 'fit_test', 'r:lead_std', 'r:lead_appb'],
         lesson='''## Why this is separate from RRP
- EPA's RRP rule protects the people who live in the building. This OSHA rule protects you. On many jobs you need both. It also covers commercial buildings, bridges and steel, of any age.
- OSHA requires this training before you start and again every year if you could be exposed at or above the action level on any day.
## What lead does
- You breathe it in or swallow it from your hands, food or cigarettes. It builds up in your blood and bones.
- Signs: tiredness, headaches, stomach pain, constipation, weak hands or wrists, trouble sleeping, being irritable. You can have too much with no signs at all.
- It harms the brain, nerves, kidneys and blood, raises blood pressure, and can hurt fertility and unborn babies in men and women.
- Lead dust on clothes can poison your family, and children most of all.
## The limits
- Action level: 30 micrograms per cubic meter of air over 8 hours. This starts air checks, medical checks and training.
- Permissible limit (PEL): 50 micrograms per cubic meter over 8 hours. Nobody may be exposed above it.
## Jobs that need protection right away
- Until air tests show otherwise, OSHA assumes these are over the limit, so protection comes first:
- Scraping, hand sanding, heat guns, tearing out lead-painted materials, and power tools with dust collection.
- Higher: power tools without dust collection, and clean-up after dry blasting.
- Highest: abrasive blasting, welding, cutting and torch burning on lead paint.
- While tests are pending you get a respirator, protective clothing, a place to change and wash, blood tests and training.
## How we control it
- The company writes a compliance plan for the job, and a competent person checks it often.
- First choice: chemical strippers, wet methods, tools with HEPA vacuums, and local exhaust instead of torching or dry sanding. Take paint off before you cut or weld steel.
- Clean with HEPA vacuums or wet methods. Never use compressed air or dry sweeping.
- Signs mark the area. Lead waste and dirty clothing go in closed, labeled containers.
## Protecting yourself
- Wear the respirator you were fitted for, after a medical check. You may ask for a powered air-purifying respirator, and the company provides it when it gives enough protection.
- Wear the coveralls, gloves and shoe covers provided. Don't shake or blow them off. They stay at work, and the company cleans them.
- Never eat, drink, smoke, chew tobacco or put on makeup in the work area. Wash your hands and face before you do any of those and at the end of the shift. Shower if there is one.
## Medical checks
- The company pays for blood tests before the job starts and on a schedule after that. You get your results in writing.
- If your blood lead reaches 50 micrograms per deciliter and a second test confirms it, you're taken off lead work until it's below 40 on two tests in a row. Your pay and benefits are protected during that time.
- Tell the office if you have signs, or if you or your partner are planning a baby.
- Never take pills or treatments that remove lead from your blood (chelation) on your own to pass a test. Only a doctor may decide that.
## Your rights
- You can see the lead standard, the compliance plan, the air results and your medical records.''',
         questions=[
             q('How often is OSHA\'s lead training repeated?', ['Every year', 'Every 5 years', 'Every 10 years', 'Never'], 0, '1926.62(l), when exposed at or above the action level on any day.'),
             q('You have EPA RRP certification. For torching lead paint off steel you also need:', ['Nothing', 'OSHA lead training, a respirator and the other OSHA protections', 'A bigger torch', 'Only gloves'], 1, 'RRP protects the residents. 1926.62 protects you.'),
             q('OSHA\'s permissible limit for lead in the air over 8 hours is:', ['5 micrograms per cubic meter', '50 micrograms per cubic meter', '500 micrograms per cubic meter', 'There is none'], 1, 'The action level is 30.'),
             q('Which job makes the most lead in the air?', ['Wet scraping', 'Washing a wall', 'Torch burning or blasting lead paint', 'Painting over it'], 2, 'These can be more than 50 times the limit.'),
             q('Air tests for your sanding job are not back yet. You:', ['Work without protection', 'Work with a respirator, protective clothing, washing and blood tests in place', 'Hold your breath', 'Sand faster'], 1, 'OSHA assumes these tasks are over the limit until tests show otherwise.'),
             q('Can you have too much lead and feel fine?', ['No', 'Yes, that is why blood tests matter', 'Only children can', 'Only if you smoke'], 1, 'Damage can start before you feel it.'),
             q('Where do your work coveralls go at the end of the day?', ['Home to wash with the family\'s clothes', 'In a closed, labeled container at work', 'On the truck seat', 'Shaken out first'], 1, 'Dust on clothes poisons families.'),
             q('Before you eat lunch, you:', ['Wipe your hands on your pants', 'Leave the area and wash your hands and face', 'Eat with gloves on', 'Eat in the work area'], 1, 'Swallowed lead counts too.'),
             q('How do you clean up lead dust?', ['Leaf blower', 'Dry broom', 'HEPA vacuum or wet methods', 'Compressed air'], 2, '1926.62(h).'),
             q('Your blood lead is 52 and a second test confirms it. What happens?', ['You keep working', 'You come off lead work, with your pay and benefits protected', 'You are fired', 'You take pills on your own'], 1, 'Medical removal protection, 1926.62(k).'),
             q('A coworker offers pills that "clean" lead from your blood. You:', ['Take one', 'Refuse: only a doctor may decide on that treatment', 'Take two before the test', 'Share them'], 1, 'Chelation without a doctor can be dangerous.'),
         ]),
    dict(title='Flagging and work-zone traffic', category=C, osha_ref='29 CFR 1926.200 to 1926.202; MUTCD Part 6',
         description='Controlling traffic safely around a work zone. SCDOT and NCDOT roads also need a course from a state-approved provider.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['backover', 'r:signs_std', 'r:workzones', 'r:mutcd'],
         lesson='''## Who may flag
- Only trained people direct traffic. OSHA requires flagging and flaggers' clothing to follow the national traffic manual, the MUTCD (1926.201).
- On SCDOT work you must finish a flagger course from an SCDOT-approved provider before you flag. NCDOT has its own list of approved providers. This lesson does not replace those courses. Ask the office which one a job needs.
- Work in or next to a public road also needs a traffic plan, and often a permit from the town, county or state. No plan, no road work.
## Setting up the zone
- A work zone has four parts, in order: advance warning signs, the transition where cones move traffic over, the work area with a buffer space, and the end where traffic goes back to normal.
- Drivers see signs first, then the flagger. Put signs out before you start and cover or remove them when nobody is flagging.
- Leave the buffer space empty: no trucks, people or material in it.
## What you wear and carry
- High-visibility clothing that meets ANSI/ISEA 107, Class 2 or 3. At night, wear Class 3 and stand in a lit spot. Hard hat, work boots, and no headphones.
- Use a STOP/SLOW paddle: at least 18 inches wide with letters at least 6 inches tall, and reflective at night. Red flags are only for emergencies.
- A two-way radio if you can't see the other flagger.
## Where to stand
- On the shoulder, facing traffic, where drivers can see you from far away. Never in the open lane.
- Alone. Don't let people gather around you, and don't stand near parked equipment or in the shade.
- Know your way out. Look for an escape path before the first car comes, and keep it clear. Never turn your back on traffic.
## Signals
- Stop: face the driver, hold the STOP side toward traffic, and raise your other hand with the palm out. After the first car has stopped, you may move to where more drivers can see you.
- Go: turn the paddle to SLOW and wave traffic through with your free hand. Never wave with the paddle or a flag.
- Slow: show the SLOW side and move your free hand up and down, palm down.
- Two flaggers: agree who leads. The other side stays stopped until the lead says the lane is clear.
- Let ambulances, fire trucks and police through as soon as it's safe.
## Dealing with drivers
- Be calm and polite. Don't argue, and don't lean on cars. If a driver ignores you, get clear, warn the crew by radio or whistle, and write down the plate.
- No phone while flagging. Ask for breaks: tired flaggers get hit.
## Inside the zone
- Most work-zone deaths of workers are from vehicles, and many are our own trucks backing up. Use spotters, backup alarms and separate walkways.
- Trucks enter and leave the zone at planned spots, with a flagger or spotter helping.''',
         questions=[
             q('An SCDOT road job needs a flagger. You passed this lesson. You:', ['May flag', 'Still need a course from an SCDOT-approved provider', 'May flag for an hour', 'May flag with a red flag'], 1, 'SCDOT accepts only approved providers.'),
             q('Where should a flagger stand?', ['In the open lane', 'On the shoulder, facing traffic, where drivers can see them', 'Behind a truck', 'In the shade with the crew'], 1, 'Visible, alone, with a way out.'),
             q('What is the main tool for flagging?', ['A red shirt', 'A STOP/SLOW paddle', 'A flashlight', 'Your bare hand'], 1, 'Red flags are for emergencies only.'),
             q('To stop traffic, you show STOP and:', ['Wave the paddle', 'Raise your other hand with the palm toward the driver', 'Step into the lane', 'Turn around'], 1, 'MUTCD Part 6.'),
             q('To let traffic go, you:', ['Wave the STOP side', 'Turn the paddle to SLOW and wave with your free hand', 'Walk away', 'Honk'], 1, 'Never wave with the paddle.'),
             q('Before the first car comes, you should know:', ['The driver\'s name', 'Your escape path', 'The speed record', 'Nothing'], 1, 'If a car doesn\'t stop, you need a way out.'),
             q('The buffer space should have:', ['The lunch table', 'Parked trucks', 'Nothing in it', 'Extra pipe'], 2, 'It gives a car that runs through room to stop.'),
             q('Flagging at night, you need:', ['Dark clothes', 'Class 3 high-visibility clothing and a lit spot', 'Only a hard hat', 'Headphones'], 1, 'Drivers must see you.'),
             q('Work stops for lunch and nobody is flagging. The flagger sign should be:', ['Left up', 'Covered or taken down', 'Moved into the lane', 'Turned upside down'], 1, 'Signs that aren\'t true teach drivers to ignore them.'),
             q('A driver yells and drives past your STOP. You:', ['Chase them', 'Get clear, warn the crew and write down the plate', 'Throw your paddle', 'Stand in front of the car'], 1, 'Protect yourself and the crew first.'),
         ]),
    dict(title='Concrete formwork, shoring and tilt-up walls', category=C, osha_ref='29 CFR 1926.701 to 1926.704, 1926.706',
         description='Building and stripping forms and shores, pouring safely, and lifting tilt-up and precast panels. Take Concrete and masonry first.',
         renew_months=36, required_for_all=False, hands_on=True,
         links=['r:concrete_std', 'r:forms_std', 'r:precast_std'],
         lesson='''## Before you build forms
- Forms and shores must hold every load without failing: wet concrete, rebar, people, equipment, and the side pressure while pouring (1926.703(a)). Wet concrete weighs about 150 pounds per cubic foot.
- The drawings for the forms, shores, jacks and working decks, with every change, must be on site. Build it the way it's drawn. No swapping parts or skipping braces.
- Don't put construction loads on a concrete structure until a qualified person says it can hold them.
## Shoring
- Inspect all shoring gear before you put it up. Damaged parts don't get used.
- Inspect the shoring right before, during and right after the pour. If something is weak or damaged, reinforce it at once.
- Sills must be sound, rigid and able to hold the load. Base plates, shore heads and screws must sit tight against the ground and the form.
- Keep it plumb. Never load a shore off center unless it was designed for that.
- Stacking single post shores needs a design by a qualified designer and an inspection by a structural engineer.
## Pouring
- Pour at the speed the plan allows. Pouring too fast can burst the forms.
- Nobody goes under the forms during the pour unless it's needed and planned. Watch for leaks, bulging, cracking sounds or movement: stop the pour and get people away.
- Never ride a concrete bucket or work under one. Stay clear of the pump hose end, and never stand over it when it's being cleared.
- Cap or guard every piece of rebar someone could fall on. Brace tall rebar columns and walls so they can't fall over.
- Cement burns: waterproof gloves, boots and eye protection. Wash it off right away.
- Falls: 6 feet or more on the face of forms or rebar needs a harness, a positioning device or a net.
## Stripping forms
- Don't remove forms or shores until the concrete can hold its own weight and the loads on it. That's shown by meeting the conditions in the plans or by a strength test. A guess doesn't count.
- Reshore as the plan says, and leave reshores in until the concrete is strong enough.
- Strip in order, keep others out from below, lower the pieces, and pull the nails.
## Tilt-up and precast
- Lifting inserts in tilt-up panels must hold at least 2 times the load. Inserts in other precast pieces, 4 times. Lifting hardware, 5 times.
- Panels are braced so they can't fall or tip until the permanent connections are done. Never loosen or remove a brace without the engineer's okay.
- Nobody goes under a panel while it's lifted or tilted. Only the people needed for the lift may be near, and never on the side it could fall toward.
- Plan the lift: crane and rigging checked, power lines, wind limit, braces attached to the panel and footings ready. High wind stops the lift.
## Post-tensioning
- Stay out from behind the jack while cables are being tightened. Only people doing the work may be there. Use signs and barriers.''',
         questions=[
             q('Drawings for forms and shoring must be:', ['At the engineer\'s home', 'On the jobsite, with all changes', 'Memorized', 'Not needed'], 1, '1926.703(a)(2).'),
             q('When do you inspect shoring?', ['Once a month', 'Right before, during and right after the pour', 'Only if it falls', 'After stripping'], 1, '1926.703(b)(3).'),
             q('During the pour a shore starts to bend. You:', ['Pour faster to finish', 'Stop the pour, get people away, and have it reinforced', 'Kick it straight', 'Watch it'], 1, 'Weak shoring is reinforced right away.'),
             q('When may forms and shores come out?', ['The next morning, always', 'When the plan\'s conditions are met or a test shows the concrete is strong enough', 'When the surface looks dry', 'When we need the lumber'], 1, '1926.703(e)(1).'),
             q('Pouring faster than the plan allows can:', ['Make stronger concrete', 'Burst the forms', 'Save the rebar', 'Do nothing'], 1, 'Side pressure goes up with pour speed.'),
             q('Lifting inserts in a tilt-up panel must hold at least:', ['The panel\'s weight once', '2 times the load', '10 times the load', 'Half the load'], 1, '1926.704(b).'),
             q('Lifting hardware must hold at least:', ['5 times the load', 'The load once', '2 times the load', '3 times the load'], 0, '1926.704(d).'),
             q('A tilt-up panel is standing on its braces. When may they come off?', ['After lunch', 'When the permanent connections are done and the engineer okays it', 'When they are in the way', 'When the wind stops'], 1, '1926.704(a).'),
             q('Who may be under a panel being tilted into place?', ['The rigger', 'Nobody, except those the rule allows for setting it, and never on the side it could fall toward', 'Anyone with a hard hat', 'The inspector'], 1, '1926.704(e).'),
             q('Rebar sticking up where someone could fall on it must be:', ['Painted orange', 'Guarded so nobody can be impaled', 'Bent by hand', 'Left alone'], 1, '1926.701(b).'),
             q('While cables are being post-tensioned, stay:', ['Behind the jack', 'Out from behind the jack', 'On top of the jack', 'Next to the cable end'], 1, 'A failed cable shoots out like a bullet.'),
         ]),
]

# Reading and Spanish videos used above. Checked Dec 28, 2026.
STD = 'https://www.osha.gov/laws-regs/regulations/standardnumber/1926/'
R_NEW = {
    'commercial_multi': ('OSHA: Multi-Employer Citation Policy (CPL 2-0.124)', 'https://www.osha.gov/enforcement/directives/cpl-02-00-124'),
    'steel_std': ('29 CFR 1926 Subpart R: Steel erection', STD + '1926SubpartR'),
    'steel_falls': ('OSHA eTool: Steel erection fall protection', 'https://www.osha.gov/etools/steel-erection/fall-protection'),
    'signal_std': ('29 CFR 1926.1428: Signal person qualifications', STD + '1926.1428'),
    'lead_std': ('29 CFR 1926.62: Lead', STD + '1926.62'),
    'lead_appb': ('29 CFR 1926.62 Appendix B: Employee standard summary', STD + '1926.62AppB'),
    'workzones': ('OSHA: Highway work zones', 'https://www.osha.gov/highway-workzones'),
    'mutcd': ('FHWA: Manual on Uniform Traffic Control Devices (MUTCD)', 'https://mutcd.fhwa.dot.gov/'),
    'forms_std': ('29 CFR 1926.703: Cast-in-place concrete (forms and shoring)', STD + '1926.703'),
    'precast_std': ('29 CFR 1926.704: Precast concrete (tilt-up)', STD + '1926.704'),
}

# English YouTube id -> (id, title) of the official Spanish version (Department of Labor channel, each checked with
# YouTube's oEmbed on Dec 28, 2026). A Spanish-speaking worker must watch these instead. Videos with no official
# Spanish version are not required in Spanish: the Spanish lesson covers the same points.
VIDEO_ES = {
    '4QcctfnUeOM': ('x17GjUEGyQs', 'Electrocución: Trabaje de manera segura con escaleras cerca de líneas eléctricas aéreas'),
    'Y2MwX738e1Y': ('Wwk0rgBzOPI', 'Prevenga electrocuciones: Trabaje de manera segura con grúas cerca de líneas de alta tensión'),
    '0PAuHfdVimk': ('Zkl1zMiPIC0', 'Evaluaciones médicas para trabajadores que usan respiradores'),
    'Tzpz5fko-fg': ('Ltc55kniS7c', 'Protección respiratoria en la industria en general'),
    'UYMb1XZ83zQ': ('MybFvRDb0Tc', 'Caídas en la construcción: Aberturas en el suelo'),
    '-_HCde2jI34': ('Nd9RWLvcpUE', 'Caídas en la construcción: Andamios fijos'),
    '_2YFDJCXM74': ('50ftrd9rjfI', 'Caídas en la construcción: Reparación del techo'),
    'T43u0i8bQ34': ('zo2qBqXS9Qs', 'Caídas en la construcción: Claraboyas'),
    'kRUywsBpWY8': ('m88kSUNx-RQ', 'Caídas en la construcción: Trabajo en cornisa'),
    'o60TBPnrJgg': ('xU__8cJ4dEY', 'Excavaciones en la construcción: Clasificación del suelo'),
    'cFYkeT0Yk6k': ('oRrnNUws7_k', 'Excavaciones en la construcción: Excavaciones'),
    '_o0T9G40Ehc': ('NHVwe6qGobE', 'Golpes en la construcción: Vehículos retrocediendo'),
    'nZqNvyqkhXA': ('GR7nRnm-X8w', 'Golpes en la construcción: Grúas en movimiento'),
    'aLDvPGSXzrU': ('5_rfOKUBQ4I', 'Monóxido de carbono en la construcción: Sierras portátiles de gasolina'),
    'xPfR7tf9YU4': ('mxxZFX3sdrI', 'Torceduras y desgarres en la construcción: Colocación de piedra'),
    'XEqoGPZLZ8U': ('_kgXtDSQzUI', 'Torceduras y desgarres en la construcción: Tendido de cables'),
}

# What the trainer watches the person do before signing. Shown as a checklist on the office's sign-off form;
# every line must be checked. Trainings marked hands_on without a list here use GENERIC.
GENERIC = ['Explained the main hazards of this work in their own words', 'Did the task safely while I watched', 'Asked questions and got answers']
PRACTICAL = {
    'New hire safety orientation': ['Pointed out exits, shutoffs, first aid kit and extinguisher on a real job', 'Said what to do and who to call if someone is hurt', 'Put on their PPE correctly', 'Asked questions and got answers'],
    'Fall protection': ['Inspected a harness and lanyard and said what would fail it', 'Put the harness on and adjusted it to fit', 'Picked a proper anchor and tied off', 'Pointed out fall hazards and holes on a real job', 'Explained the rescue plan'],
    'Ladders and stairways': ['Picked the right ladder and checked its rating', 'Inspected it and said what would tag it out', 'Set up an extension ladder at 4 to 1, 3 feet above the landing, and secured it', 'Climbed and worked with 3 points of contact', 'Set up a stepladder fully open and locked'],
    'Scaffolds': ['Said the maximum load for this scaffold', 'Checked guardrails, planks, footing and access before climbing', 'Used the ladder or stairs, not the braces', 'Locked the wheels on a rolling scaffold', 'Pointed out power lines and falling object hazards'],
    'Power tools and hand tools': ['Checked guards, cords and switches before use', 'Unplugged or removed the battery before changing a blade or disc', 'Used a saw and a grinder safely while I watched', 'Wore the right eye, face and ear protection'],
    'Lockout/tagout (hazardous energy)': ['Found every energy source on real equipment', 'Shut it down, locked it and tagged it with their own lock', 'Released stored energy', 'Proved it was dead by testing or trying to start it', 'Removed the lock in the right order'],
    'Lead-safe work practices (EPA RRP)': ['Set up signs, plastic and containment', 'Showed safe paint removal, no banned methods', 'Cleaned with a HEPA vacuum and wet wiping', 'Removed protective clothing and washed up before leaving'],
    'Respiratory protection': ['Has a medical clearance and a fit test on file for this respirator', 'Inspected the respirator and picked the right cartridge or filter', 'Put it on and did both seal checks', 'Took it off, cleaned it and stored it'],
    'Excavation and trenching': ['Pointed out the protection, exit ladder and soil pile distance on a real trench', 'Said the warning signs of a cave-in', 'Said when to stay out and who the competent person is'],
    'Confined spaces': ['Pointed out a confined space and said whether it needs a permit', 'Named its possible hazards', 'Said this training does not clear them to enter', 'Said what to do if someone is down inside'],
    'First aid, CPR and bloodborne pathogens': ['Showed a current first aid and CPR card', 'Put on and took off gloves without touching the outside', 'Showed the first aid kit and eyewash on the truck or job', 'Explained what to do after contact with blood'],
    'OSHA 10-hour construction card': ['I saw the card and a photo of it is on file'],
    'Nail guns and powder-actuated tools': ['Checked the trigger type and safety tip', 'Disconnected the air or battery before clearing a jam', 'Nailed safely with the free hand 12 inches away', 'If using a powder-actuated tool: has the maker\'s operator card for that model'],
    'Aerial lifts (boom lifts)': ['Did the pre-use check and tested ground and platform controls', 'Showed emergency lowering', 'Tied off to the basket anchor', 'Checked the ground, overhead and power lines', 'Drove, raised and lowered this model safely'],
    'Scissor lifts': ['Did the pre-use check and tested the controls', 'Showed emergency stop and lowering', 'Closed the gate and stayed off the rails', 'Checked the ground and overhead', 'Drove, raised and lowered this model safely'],
    'Forklifts and telehandlers': ['Did the pre-shift check on this truck', 'Picked up, carried and set down a load safely', 'Drove with the load low, looked back in reverse, and used a ramp correctly', 'Read the load plate or load chart', 'Wore the seat belt and said what to do in a tip-over'],
    'Heavy equipment (skid steers, mini excavators, backhoes)': ['Did the walk-around check', 'Got on and off with 3 points of contact', 'Operated this machine safely with people kept clear', 'Checked for 811 marks before digging', 'Parked it with the bucket down and the key out'],
    'Electrical trade work': ['Found and locked out the right breaker', 'Tested live, dead, live', 'Swapped a device safely', 'Said which work goes to our licensed electrician'],
    'Plumbing': ['Shut off and drained the line', 'Soldered with a shield, extinguisher and fire watch', 'Leak-tested gas with soap solution or a detector, if doing gas work', 'Used PPE for drain and sewer work'],
    'Welding, cutting and brazing': ['Set up, leak-tested and secured cylinders', 'Cleared or covered combustibles and set a fire watch', 'Checked leads, ground and ventilation', 'Wore the right lens, gloves and clothing', 'Welded or cut safely while I watched'],
    'Framing: wood': ['Used a sequential nailer safely', 'Braced a wall right after raising it', 'Used fall protection at 6 feet or more', 'Cut lumber with the work supported and guard working'],
    'Framing: steel (light-gauge and structural)': ['Handled studs with cut-resistant gloves', 'Used the chop saw with face shield and hot work precautions', 'Worked from a lift or scaffold correctly', 'Said why structural steel needs separate training'],
    'Roofing': ['Installed a roof anchor and tied off', 'Set and secured the ladder', 'Covered or guarded an opening or skylight', 'Kept the drop zone clear', 'Worked safely on this roof\'s slope'],
    'HVAC': ['Locked out the disconnect and tested dead', 'Discharged a capacitor with the proper tool', 'Showed an EPA 608 card, if opening refrigerant circuits', 'Brazed with nitrogen and a fire watch, if brazing'],
    'Exterior: siding, gutters, windows and doors': ['Checked for power lines before raising a ladder', 'Raised and secured a long ladder with a partner', 'Cut fiber cement with dust control', 'Handled a large window or door with a partner'],
    'Finish carpentry and cabinets': ['Used the table saw with guard, riving knife and push stick', 'Used the miter saw with hands outside the marked zone', 'Unplugged before changing a blade or bit', 'Hung an upper cabinet safely with help'],
    'Water heaters and gas appliances': ['Shut off and proved off gas, power and water', 'Leak-tested the gas connection', 'Checked venting and tested for carbon monoxide', 'Installed the relief valve and discharge pipe correctly', 'Moved the tank with a dolly and a helper'],
    'Site supervisor and competent person duties': ['Walked a real site with me and found the hazards', 'Said how they would fix each one, best control first', 'Filled out an inspection record', 'Ran a short safety talk the crew understood', 'Said who to call and how fast after a serious injury'],
    'Trenching competent person': ['Did a visual test and a manual test on real soil and classified it correctly', 'Picked a protective system for that soil and depth', 'Read the trench box or shoring data', 'Did and wrote down a full trench inspection', 'Said when they would pull everyone out'],
    'Scaffold building and inspection': ['Inspected the parts and rejected bad ones', 'Built it on proper footing, level, braced and tied', 'Installed planks, guardrails and access correctly', 'Said the load it holds and the fall protection for builders', 'Did and wrote down a full inspection', 'Took it down in the right order'],
    'Structural steel erection': ['Trained on site by a qualified person in fall hazards and the gear used', 'Inspected and used their fall protection on steel', 'If connecting: trained in connecting and shown safe two-bolt connections', 'If decking in a controlled zone: trained in its limits and access', 'If rigging multiple lifts: trained in that procedure', 'Said the site plan for hoisting and rescue'],
    'Rigging and crane signals': ['Signaling: showed every standard hand signal correctly', 'Signaling: directed a real or practice lift by the signals listed in the notes', 'Rigging: inspected slings, shackles and hooks and rejected bad ones', 'Rigging: found the load weight and picked slings for the angle', 'Rigging: rigged and test-lifted a balanced load', 'I am a qualified evaluator for the parts I checked'],
    'Permit-required confined space entry': ['Calibrated or bump-tested the meter and tested air top, middle and bottom', 'Filled out and explained a permit', 'Set up ventilation and the tripod or retrieval line', 'Practiced their role: entrant, attendant or entry supervisor (write which in the notes)', 'Said how rescue works here and that the attendant never goes in'],
    'Lead in construction (yearly)': ['Went over this job\'s lead tasks and compliance plan', 'Put on, seal-checked and took off their respirator', 'Put on and took off protective clothing without spreading dust', 'Showed the wash area and where to eat', 'Knows how blood testing and medical removal work'],
    'Flagging and work-zone traffic': ['Showed stop, slow and go with the paddle', 'Picked a safe spot and an escape path', 'Set out signs and cones in the right order', 'Practiced with a second flagger or radio', 'Has the state-approved course, if working on an SCDOT or NCDOT road'],
    'Concrete formwork, shoring and tilt-up walls': ['Built forms and shores to the drawing', 'Inspected shoring before and during a pour', 'Said when forms may be stripped on this job', 'Guarded rebar', 'For tilt-up: went over the lift plan, braces and no-go areas'],
}
