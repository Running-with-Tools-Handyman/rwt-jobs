"""The safety training catalog: lessons, official OSHA links and test questions.

    python3 tools/hr/trainings.py     # writes supabase/migrations/20261228_training_catalog_v3_*.sql

The list below is the first version. trainings_more.py adds deeper lessons and 16 trainings (Dec 16),
trainings_commercial.py adds 10 commercial trainings, fixes and the hands-on checklists (Dec 28), and
es/*.txt holds the Spanish version of every lesson and test (checked by spanish.py).

STARTER CONTENT FOR THE OWNER TO REVIEW. It is written from the OSHA construction standards (29 CFR 1926)
but is not legal advice and does not replace hands-on training by a competent person.

Every video link was checked on Dec 15, 2026: the YouTube ids are U.S. Department of Labor uploads
(checked one by one with YouTube's oEmbed, which returns the real title and channel), and the
osha.gov pages and PDFs came from searches limited to osha.gov / epa.gov.
"""
import glob
import json
import os

MAX_BYTES = 450_000   # per migration file
YT = 'https://www.youtube.com/watch?v='
V = {  # verified video titles, exactly as the Department of Labor channel names them
    'ladders': ('OSHA: 5 Things to Know about Ladder Safety', YT + 'GuPdykagKMg'),
    'res_falls': ("OSHA's Fall Protection Policies for Residential Construction", YT + 'tRlKlPxKvag'),
    'prevent_falls': ('OSHA: Prevent Falls (PSA)', YT + 'SGEkyfnfPLA'),
    'leading_edge': ('Falls in Construction: Leading Edge Work', YT + 'kRUywsBpWY8'),
    'skylights': ('Falls in Construction: Skylights', YT + 'T43u0i8bQ34'),
    'floor_openings': ('Falls in Construction: Floor Openings', YT + 'UYMb1XZ83zQ'),
    'fixed_scaffolds': ('Falls in Construction: Fixed Scaffolds', YT + '-_HCde2jI34'),
    'reroofing': ('Falls in Construction: Reroofing (OSHA video page)', 'https://www.osha.gov/vtools/construction/reroofing-fnl-eng-web'),
    'trench1': ('Stand Up for Safety: Trench and Excavation Safety, part 1', YT + 'sx1UCWtdCZM'),
    'trench2': ('Stand Up for Safety: Trench and Excavation Safety, part 2', YT + 'GrJznskVuZI'),
    'trenching': ('Excavations in Construction: Trenching', YT + 'cFYkeT0Yk6k'),
    'soil': ('Excavations in Construction: Soil Classification (OSHA video page)', 'https://www.osha.gov/vtools/construction/soil-testing-fnl-eng-web'),
    'backover': ('Struck-by Accidents in Construction: Vehicle Back-Over', YT + '_o0T9G40Ehc'),
    'panel': ('Electrical Panel Repair Results in Electrocution', YT + '-XiBHmsYOw0'),
    'welder_shock': ('Repair Welder Electrocuted', YT + 'QPnNJpXKBl8'),
    'ladder_lines': ('Work Safely with Ladders Near Power Lines (OSHA video page)', 'https://www.osha.gov/vtools/construction/ladder-powerline-fnl-eng-web'),
    'silica_saw': ('Controlling Silica: Handheld Power Saws (Any Blade Diameter)', YT + 'pfYI31pF4Ng'),
    'silica_masonry': ('Controlling Silica in Construction: Stationary Masonry Saws', YT + 'Eu0s4-ZLw9I'),
    'silica_grind': ('Controlling Silica: Handheld Grinders for Uses Other Than Mortar Removal', YT + 'X520VC-M3BI'),
    'silica_tuck': ('Controlling Silica: Handheld Grinders for Mortar Removal (Tuckpointing)', YT + 'D8Khz9vTdAk'),
    'silica_jack': ('Controlling Silica: Jackhammers and Handheld Powered Chipping Tools', YT + 'e2uRD2dJ8vs'),
    'silica_overview': ('Protecting Workers from Silica Hazards in the Workplace', YT + '-kQmLYqIR2A'),
    'heat': ('Remembering Tim: A life lost to heat illness at work', YT + 'o3ULhPd0KQg'),
    'hearing': ('Prevent Hearing Loss', YT + 'S5tMPVI5oZg'),
    'co': ('Carbon Monoxide in Construction: Portable Gas-Powered Equipment', YT + 'aLDvPGSXzrU'),
    'respirators': ('Respirator Safety', YT + 'Tzpz5fko-fg'),
    'fit_test': ('Respirator Fit Testing', YT + 'D38BjgUdL5U'),
    'rights': ("OSHA: Young Workers' Rights", YT + 'bDprrB1xC1I'),
    'stone': ('Sprains and Strains: Laying Stone (OSHA video page)', 'https://www.osha.gov/vtools/construction/stone-laying-fnl-eng-web'),
    'cables': ('Sprains and Strains: Pulling Cables (OSHA video page)', 'https://www.osha.gov/vtools/construction/pullingcables-fnl-eng-web'),
}
R = {  # verified osha.gov / epa.gov reading
    'residential': ('OSHA: Residential construction hazards and solutions', 'https://www.osha.gov/residential-construction/hazards-solutions'),
    'digest': ('OSHA Construction Industry Digest (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA2202.pdf'),
    'falls': ('OSHA: Fall protection', 'https://www.osha.gov/fall-protection'),
    'falls_book': ('OSHA: Fall Protection in Construction (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA3146.pdf'),
    'ladders': ('OSHA publications: Stairways and ladders', 'https://www.osha.gov/publications/bytopic/stairways-and-ladders'),
    'scaffold_guide': ('OSHA: A Guide to Scaffold Use in Construction (PDF)', 'https://osha.gov/sites/default/files/publications/osha3150.pdf'),
    'scissor_card': ('OSHA: Working Safely with Scissor Lifts (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA3842.pdf'),
    'scissor_etool': ('OSHA eTool: Scissor lifts', 'https://www.osha.gov/etools/scaffolding/scissor-lifts'),
    'aerial_etool': ('OSHA eTool: Aerial lifts', 'https://www.osha.gov/etools/scaffolding/aerial-lifts'),
    'aerial_fact': ('OSHA fact sheet: Aerial lifts (PDF)', 'https://www.osha.gov/sites/default/files/publications/AERIAL_LIFTS.pdf'),
    'aerial_std': ('29 CFR 1926.453: Aerial lifts', 'https://www.osha.gov/laws-regs/regulations/standardnumber/1926/1926.453'),
    'forklift': ('OSHA: Powered industrial trucks (forklifts)', 'https://www.osha.gov/powered-industrial-trucks'),
    'forklift_training': ('OSHA eTool: Forklift training', 'https://www.osha.gov/etools/powered-industrial-trucks/training'),
    'forklift_preop': ('OSHA eTool: Forklift pre-operation check', 'https://www.osha.gov/etools/powered-industrial-trucks/operating-forklift/pre-operation'),
    'struckby': ('OSHA Focus Four: Struck-by hazards (PDF)', 'https://www.osha.gov/sites/default/files/struckby_ig.pdf'),
    'caught': ('OSHA Focus Four: Caught-in or -between hazards (PDF)', 'https://www.osha.gov/sites/default/files/caught_iorb_ig.pdf'),
    'skidsteer': ('OSHA letter: training for skid-steer loader operators', 'https://www.osha.gov/laws-regs/standardinterpretations/2004-11-05'),
    'trench': ('OSHA: Trenching and excavation', 'https://www.osha.gov/trenching-excavation'),
    'trench_book': ('OSHA: Trenching and Excavation Safety (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA2226.pdf'),
    'electr': ('OSHA Focus Four: Electrocution hazards (PDF)', 'https://www.osha.gov/sites/default/files/electr_ig.pdf'),
    'electr_book': ('OSHA: Controlling Electrical Hazards (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA3075.pdf'),
    'loto': ('OSHA: Control of hazardous energy (lockout/tagout)', 'https://www.osha.gov/control-hazardous-energy'),
    'loto_fact': ('OSHA fact sheet: Lockout/tagout (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHAFS3529.pdf'),
    'hazcom': ('29 CFR 1910.1200: Hazard communication', 'https://www.osha.gov/laws-regs/regulations/standardnumber/1910/1910.1200'),
    'pictograms': ('OSHA: Hazard communication pictograms', 'https://www.osha.gov/hazcom/pictograms'),
    'nailgun': ('OSHA: Nail gun safety', 'https://www.osha.gov/nail-gun-safety'),
    'nailgun_guide': ('OSHA/NIOSH: Nail Gun Safety guide (PDF)', 'https://www.osha.gov/sites/default/files/publications/NailgunFinal_508_02_optimized.pdf'),
    'heat': ('OSHA: Heat', 'https://www.osha.gov/heat-exposure'),
    'heat_guide': ('OSHA: Heat Illness Prevention Training Guide (PDF)', 'https://www.osha.gov/sites/default/files/osha_heattraining_guide_0411.pdf'),
    'welding': ('OSHA: Welding, cutting and brazing standards', 'https://www.osha.gov/welding-cutting-brazing/standards'),
    'welding_j': ('29 CFR 1926 Subpart J: Welding and cutting', 'https://www.osha.gov/laws-regs/regulations/standardnumber/1926/1926SubpartJ'),
    'confined_res': ('OSHA: Confined Spaces in Residential Construction (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA3914.pdf'),
    'confined_faq': ('OSHA: Confined spaces in construction FAQ', 'https://www.osha.gov/confined-spaces-construction/faq'),
    'sewer': ('OSHA: Confined Spaces in Construction: Sewer Systems (PDF)', 'https://www.osha.gov/sites/default/files/publications/OSHA3789.pdf'),
    'rrp': ('EPA: Renovator certification and training FAQ', 'https://www.epa.gov/lead/frequent-questions-about-renovator-certification-training-under-rrp-rule'),
    'rrp_firm': ('EPA: RRP firm certification', 'https://www.epa.gov/lead/renovation-repair-and-painting-program-firm-certification'),
    'outreach': ('OSHA Outreach Training Program (10- and 30-hour)', 'https://www.osha.gov/training/outreach'),
    'outreach_faq': ('OSHA Outreach Training FAQ', 'https://www.osha.gov/training/outreach/faq'),
    'smallbiz': ('OSHA Small Business Safety and Health Handbook (PDF)', 'https://www.osha.gov/sites/default/files/publications/SMALL-BUSINESS.pdf'),
}


def vids(*keys):
    return [{'title': V[k][0], 'url': V[k][1], 'kind': 'video'} for k in keys]


def reads(*keys):
    return [{'title': R[k][0], 'url': R[k][1], 'kind': 'read'} for k in keys]


# q(question, [choices], index of right answer, why)
def q(question, choices, answer, explain):
    assert 0 <= answer < len(choices)
    return (question, choices, answer, explain)


T = []  # each: dict(title, category, osha_ref, description, renew_months, required_for_all, hands_on, lesson, links, questions)


def add(**k):
    T.append(k)


# ======================= CORE: every employee =======================
add(title='New hire safety orientation', category='core', osha_ref='29 CFR 1926.20, 1926.21, 1926.35, 1904.39',
    description='First-day walk-through: how we work safely, your rights, and what to do if someone gets hurt.',
    renew_months=None, required_for_all=True, hands_on=True,
    lesson='''- OSHA's construction rules (29 CFR 1926) apply to every job we do, homes and commercial buildings alike. South Carolina and North Carolina run their own OSHA programs (SC OSHA and NC OSH) that enforce the same rules or stricter ones.
- The "Focus Four" cause most construction deaths: falls, struck-by, caught-in or between, and electrocution. Most of your trainings come back to these four.
- Stop-work authority: anyone can stop a task that looks unsafe. Call the office. Nobody gets in trouble for stopping a job to ask.
- Report every injury, near miss, and unsafe condition the same day, however small.
- If someone is badly hurt: call 911 first, then the office. Know the address of the job before you start work.
- The company has to report to OSHA any work-related death within 8 hours, and any in-patient hospital stay, amputation or loss of an eye within 24 hours. That's why the office needs to hear right away.
- Your rights: a safe workplace, training in a language you understand, seeing the injury records, and reporting hazards or injuries without being punished for it.
- No alcohol or drugs on the job. Tell your supervisor if a medicine makes you drowsy.
- Before you start a new kind of work, you need the training for it in this app, plus a hands-on check from your supervisor.''',
    links=vids('rights') + reads('residential', 'smallbiz'),
    questions=[
        q('What are OSHA\'s "Focus Four" construction hazards?', ['Falls, struck-by, caught-in/between, electrocution', 'Fire, flood, theft, weather', 'Noise, dust, heat, cold', 'Ladders, lifts, cranes, trucks'], 0, 'These four cause most construction deaths.'),
        q('You see something unsafe on a job. What should you do?', ['Keep working and mention it at the end of the week', 'Stop the task and call the office', 'Fix it only if the homeowner asks', 'Post about it online'], 1, 'Everyone has stop-work authority.'),
        q('When should you report a small cut or near miss?', ['Only if you need a doctor', 'At the end of the job', 'The same day', 'Never, it is too small'], 2, 'Report everything the same day.'),
        q('A coworker is seriously injured. What first?', ['Call the office', 'Call 911', 'Drive them home', 'Take photos'], 1, 'Call 911 first, then the office.'),
        q('Can you be punished for reporting a hazard or an injury?', ['Yes, if it slows the job', 'No, the law protects you', 'Only if you are new', 'Only if it costs money'], 1, 'Reporting is protected. Retaliation is illegal.'),
        q('Within how many hours must the company report a hospitalization to OSHA?', ['8', '24', '72', 'No need to report'], 1, 'In-patient hospitalization, amputation or eye loss: 24 hours. A death: 8 hours.'),
    ])

add(title='Fall protection', category='core', osha_ref='29 CFR 1926 Subpart M (1926.500-503)',
    description='Roofs, decks, floor openings and edges: when fall protection is required and how to use it.',
    renew_months=12, required_for_all=True, hands_on=True,
    lesson='''- Falls are the top killer in construction. On residential and commercial work, you need fall protection at 6 feet or more above a lower level.
- The three main kinds: guardrails, safety nets, and personal fall arrest (full-body harness, lanyard or lifeline, and anchor).
- Guardrail top rails sit at 42 inches (plus or minus 3) and have to hold 200 pounds.
- Cover holes, like skylights and floor openings, with a cover that's secured, can hold twice the expected weight, and is marked "HOLE" or "COVER". Skylights are not covers.
- A fall arrest anchor has to hold 5,000 pounds per worker, or be designed by a qualified person. Never tie off to a vent pipe, gutter or guardrail.
- Set it up so you can't free-fall more than 6 feet or hit the level below. Check the harness and lanyard before every use. Take a harness out of service after it stops a fall.
- Body belts are not allowed for fall arrest.
- Have a rescue plan before you go up. Someone hanging in a harness needs to be rescued quickly.
- OSHA requires training by a competent person, plus a written record of it. That's what this training and its sign-off are.''',
    links=vids('res_falls', 'prevent_falls', 'leading_edge', 'skylights', 'floor_openings', 'reroofing') + reads('falls', 'falls_book'),
    questions=[
        q('At what height does OSHA require fall protection on construction work?', ['4 feet', '6 feet', '10 feet', '15 feet'], 1, '6 feet or more above a lower level (1926.501).'),
        q('How strong must a personal fall arrest anchor be (if not engineered)?', ['500 lb', '1,000 lb', '2,500 lb', '5,000 lb per worker'], 3, '5,000 lb per attached worker.'),
        q('Which is a good anchor point?', ['Plumbing vent', 'Gutter', 'A rated roof anchor installed per the maker', 'A guardrail'], 2, 'Only rated anchors or engineered points.'),
        q('A skylight on a roof should be treated as:', ['Safe to step on', 'A hole that needs a cover or guardrail', 'A place to set tools', 'Only dangerous when wet'], 1, 'Skylights are not covers; people fall through them.'),
        q('A floor-hole cover must be:', ['Painted any color', 'Secured, strong enough for twice the load, and marked HOLE or COVER', 'Made of cardboard', 'Removed at lunch'], 1, '1926.502(i).'),
        q('After a harness stops a fall, you should:', ['Keep using it', 'Wash it', 'Take it out of service', 'Loan it out'], 2, 'Arrested-fall equipment comes out of service.'),
    ])

add(title='Ladders and stairways', category='core', osha_ref='29 CFR 1926 Subpart X (1926.1050-1060)',
    description='Picking, setting up and climbing ladders safely.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Pick the right ladder for the job, and check its duty rating against your weight plus your tools and materials.
- Inspect it before use. A cracked rail, a bent or missing rung, or a broken spreader means it gets tagged "Do Not Use" and comes off the job.
- Set an extension ladder at a 4-to-1 angle: 1 foot out at the base for every 4 feet of height. Run it at least 3 feet past the landing, and tie it off.
- Use a stepladder fully open and locked. Never stand on the top step or top cap, and never use a closed stepladder leaning against a wall.
- Keep 3 points of contact and face the ladder. Don't carry anything that could make you lose your balance; use a tool belt or a hand line.
- Near electrical work or power lines, use fiberglass ladders, never metal. Stay at least 10 feet from overhead lines.
- Set the ladder on firm, level footing, and keep the base area clear.
- Any step up or down of 19 inches or more needs a ladder or stairway.''',
    links=vids('ladders', 'ladder_lines') + reads('ladders'),
    questions=[
        q('The correct angle for an extension ladder is:', ['1 foot out for every 2 feet up', '1 foot out for every 4 feet up', 'Straight up', 'Whatever feels right'], 1, 'The 4-to-1 rule.'),
        q('How far must a ladder extend above the landing?', ['1 foot', '3 feet', '6 feet', 'It does not need to'], 1, '3 feet above the landing.'),
        q('On a stepladder, you may stand on:', ['The top cap', 'The top step', 'Steps below the top step', 'The spreader'], 2, 'Never the top step or cap.'),
        q('Near electrical work, use a ladder made of:', ['Aluminum', 'Fiberglass', 'Steel', 'Any metal'], 1, 'Non-conductive side rails.'),
        q('You find a cracked side rail. You should:', ['Tape it', 'Use it carefully', 'Tag it "Do Not Use" and remove it', 'Give it to a helper'], 2, 'Defective ladders come out of service.'),
    ])

add(title='Scaffolds', category='core', osha_ref='29 CFR 1926 Subpart L (1926.450-454)',
    description='Building, inspecting and working from frame, baker and mobile scaffolds.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Scaffolds are put up, moved and taken down only under a competent person, and that person inspects them before every shift.
- Above 10 feet, you need fall protection: guardrails, or a harness where the rules allow it.
- Plank the platform fully. Platforms are at least 18 inches wide, and planks either overlap or are cleated so they can't slide.
- Footing: base plates on mudsills on solid ground. Never set a scaffold on bricks, blocks or buckets.
- Access: use a ladder or stair once the platform is more than 2 feet above or below where you step off. Don't climb the cross braces.
- A scaffold has to hold 4 times its intended load. Don't overload it with materials.
- On baker or mobile scaffolds, lock the casters before you climb. Nobody rides on one while it moves unless every OSHA condition is met.
- Stay at least 10 feet from power lines.
- Guy or tie the scaffold once its height is more than 4 times its base width.''',
    links=vids('fixed_scaffolds') + reads('scaffold_guide'),
    questions=[
        q('Above what height must you have fall protection on a scaffold?', ['6 feet', '10 feet', '15 feet', '20 feet'], 1, '1926.451(g)(1): 10 feet.'),
        q('Who inspects a scaffold before each shift?', ['Anyone', 'The homeowner', 'A competent person', 'Nobody if it looked fine yesterday'], 2, '1926.451(f)(3).'),
        q('Scaffold legs should rest on:', ['Concrete blocks', 'Base plates and mudsills on solid ground', 'Buckets', 'Bare mud'], 1, 'Never on unstable objects.'),
        q('How do you get onto a platform 6 feet up?', ['Climb the cross braces', 'A ladder or stair access', 'Jump', 'Stand on a bucket'], 1, 'Cross braces are not ladders.'),
        q('Before climbing a baker scaffold you must:', ['Unlock the casters', 'Lock the casters', 'Remove the guardrails', 'Load it with drywall'], 1, 'Locked wheels keep it from rolling.'),
    ])

add(title='Hazard communication (chemicals and SDS)', category='core', osha_ref='29 CFR 1926.59 / 1910.1200',
    description='Reading labels and Safety Data Sheets for the products we use.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Every chemical we use has a label and a Safety Data Sheet (SDS). The SDS binder or app is in [Owner: where].
- The label shows the product name, a signal word, pictograms, hazard statements, precautions, and the supplier.
- Signal words: "Danger" means a more severe hazard. "Warning" means less severe.
- The SDS has 16 sections. The ones you'll use most: Section 2 (hazards), Section 4 (first aid), Section 7 (handling and storage), and Section 8 (PPE and exposure limits).
- If you pour a product into a spray bottle or bucket you won't use up right away, label that container too.
- Common products on our jobs: PVC primer and cement, caulks and adhesives, paint thinners and mineral spirits, thinset and grout (silica), spray foam (isocyanates), drain cleaners, and bleach.
- Never mix chemicals. Bleach plus ammonia, or bleach plus acids, makes toxic gas.
- You have a right to see the SDS for anything you work with.''',
    links=reads('pictograms', 'hazcom'),
    questions=[
        q('Which signal word means the more severe hazard?', ['Caution', 'Warning', 'Danger', 'Notice'], 2, '"Danger" is more severe than "Warning".'),
        q('Which SDS section tells you what PPE to wear?', ['Section 2', 'Section 4', 'Section 8', 'Section 16'], 2, 'Section 8: exposure controls/PPE.'),
        q('Which SDS section has first-aid steps?', ['Section 1', 'Section 4', 'Section 9', 'Section 12'], 1, 'Section 4: first-aid measures.'),
        q('You pour thinner into a spray bottle to use tomorrow. You must:', ['Label the bottle', 'Hide it', 'Nothing', 'Add water'], 0, 'Secondary containers need labels.'),
        q('Mixing bleach with ammonia:', ['Cleans better', 'Makes a toxic gas', 'Is required for mold', 'Is fine outdoors'], 1, 'Never mix cleaning chemicals.'),
    ])

add(title='Personal protective equipment', category='core', osha_ref='29 CFR 1926 Subpart E (1926.95-107), 1926.52, 1926.101',
    description='Picking and wearing the right eye, ear, head, hand, foot and high-visibility protection.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- PPE is the last line of defense. First remove the hazard or guard it, then wear the PPE.
- Eyes: wear ANSI Z87.1 safety glasses for any cutting, drilling, nailing, grinding or overhead work. Grinding and chemicals also need a face shield or goggles.
- Ears: if you have to shout to be heard by someone about 3 feet away, it's too loud. Wear earplugs or muffs around saws, grinders, hammer drills, nail guns and compressors.
- Head: wear a hard hat where things can fall, where you can bump your head, or near electrical hazards, and on every commercial site. Replace it after a hit, or when it's cracked or past its service life.
- Hands: match the glove to the task (cut, chemical, or impact). Never wear gloves around a drill press or anything spinning that could catch the glove.
- Feet: wear sturdy work boots, and safety-toe boots on commercial sites and when handling heavy materials.
- Wear a high-visibility vest near traffic or moving equipment.
- The company pays for required PPE. Tell the office when something is worn out or missing.''',
    links=vids('hearing') + reads('digest'),
    questions=[
        q('Safety glasses for construction should be marked:', ['UV400', 'ANSI Z87.1', 'Polarized', 'Any brand'], 1, 'Z87.1 is the impact standard.'),
        q('A simple sign noise is too loud:', ['You have to shout to be heard about 3 feet away', 'You can hear birds', 'The radio is on', 'Your phone rings'], 0, 'Then wear hearing protection.'),
        q('Who pays for required PPE (except things like ordinary work boots)?', ['The employee', 'The company', 'The homeowner', 'Split 50/50'], 1, 'OSHA requires the employer to pay for most required PPE.'),
        q('A hard hat that took a hard hit should be:', ['Kept', 'Replaced', 'Painted', 'Taped'], 1, 'Impact damage may not show.'),
        q('PPE is:', ['The first fix for any hazard', 'The last line of defense', 'Optional on small jobs', 'Only for commercial jobs'], 1, 'Remove or guard the hazard first.'),
    ])

add(title='Power tools and hand tools', category='core', osha_ref='29 CFR 1926 Subpart I (1926.300-307)',
    description='Saws, drills, grinders, nail guns, powder-actuated and gas tools.',
    renew_months=12, required_for_all=True, hands_on=True,
    lesson='''- Leave every guard on. Never pin back a blade guard or take the guard off a grinder.
- Unplug the tool, or pull the battery, before you change a blade, bit or disc.
- Inspect cords and plugs every day. Don't use a cord with a missing ground pin or damaged jacket. Never carry a tool by its cord or yank the cord to unplug it.
- Use GFCI protection on every cord outdoors or in wet areas.
- Grinders: the disc has to be rated for the grinder's RPM, so check both labels. Use the side handle, and stand out of the line of the disc.
- Nail guns: a full sequential trigger has about half the injury risk of a contact (bump) trigger. Keep your free hand at least 12 inches from the nailing point, and never bypass the safety.
- Powder-actuated tools (like a Hilti or Ramset) need specific training and a card before you use one.
- Gas saws, generators and compressors make carbon monoxide. Never run them inside, in a garage, or in a crawlspace.
- Keep cords and hoses out of walkways. Secure air hoses so they can't whip.''',
    links=vids('co') + reads('nailgun', 'nailgun_guide'),
    questions=[
        q('Before changing a saw blade you must:', ['Unplug it or remove the battery', 'Turn it off only', 'Let it slow down', 'Ask a coworker to hold the switch'], 0, 'Remove the power source.'),
        q('Which nail gun trigger has the lowest injury risk?', ['Contact (bump) trigger', 'Full sequential trigger', 'Single-actuation with taped trigger', 'Any'], 1, 'NIOSH: about half the risk of contact triggers.'),
        q('Running a gas generator in a crawlspace is:', ['Fine with a fan', 'Dangerous: carbon monoxide', 'Fine for an hour', 'Required for lights'], 1, 'CO kills, even with a fan.'),
        q('A grinder disc must be:', ['Any size that fits', 'Rated at or above the grinder\'s RPM', 'Used without a guard', 'Reused after cracking'], 1, 'Over-speed discs explode.'),
        q('Outdoors and in wet areas, cords must be protected by:', ['A surge strip', 'A GFCI', 'Duct tape', 'Nothing'], 1, 'GFCI on all temporary power.'),
    ])

add(title='Electrical safety', category='core', osha_ref='29 CFR 1926 Subpart K (1926.400-449), 1926.1408',
    description='Staying clear of live circuits and overhead lines. Panel work and new circuits go to our licensed electrician.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Treat every wire as live until it's tested. Test before you touch: check your tester on a known live circuit, test the circuit you're working on, then check the tester again.
- Our rule: panel work and new circuits go to our licensed electrician. Don't open a panel.
- Use GFCI on all temporary power, and use cords rated for outdoor and hard use. Never remove the ground pin.
- Don't staple cords, hang them on nails, or run them through doorways where they get pinched.
- Overhead power lines: keep yourself, ladders, tools and equipment at least 10 feet away from lines up to 50 kV. Look up before you raise anything.
- Electrical shock can kill at currents too low to trip a breaker. If someone is being shocked, don't touch them. Kill the power first, then call 911.
- Water and electricity: no power tools in standing water, and keep cords out of puddles.
- Before cutting into walls, ceilings or floors, check what's behind them: wires, pipes and gas lines.''',
    links=vids('panel', 'ladder_lines') + reads('electr', 'electr_book'),
    questions=[
        q('How close may you get to an overhead power line (up to 50 kV)?', ['3 feet', '5 feet', '10 feet', 'Touching is fine if insulated'], 2, 'Keep 10 feet clearance.'),
        q('"Test before touch" means:', ['Touch it quickly', 'Check the tester, test the circuit, then check the tester again', 'Ask the homeowner', 'Flip the breaker and trust it'], 1, 'The live-dead-live check.'),
        q('Who does panel work and new circuits for us?', ['Any employee', 'Our licensed electrician', 'The homeowner', 'Whoever is closest'], 1, 'Company rule.'),
        q('A coworker is being shocked. First:', ['Grab them', 'Kill the power, then call 911', 'Throw water', 'Pull them with your hand'], 1, 'Never touch someone being shocked.'),
        q('Temporary power cords outdoors must be:', ['Indoor rated', 'GFCI protected with the ground pin intact', 'Stapled to studs', 'Spliced with tape'], 1, '1926.404(b)(1).'),
    ])

add(title='Lockout/tagout (hazardous energy)', category='core', osha_ref='29 CFR 1926.417, 1910.147',
    description='Making equipment and circuits safe before you service them: electrical, gas, water, air and stored energy.',
    renew_months=12, required_for_all=True, hands_on=True,
    lesson='''- Lockout stops a machine or circuit from starting up or being turned on while you work on it.
- The steps: 1) tell the people affected, 2) shut it down, 3) isolate it (breaker, valve, unplug), 4) put on your own lock and tag, 5) release stored energy (bleed air, drain water, block parts that could move, discharge capacitors), 6) verify by trying to start it or testing it.
- Each person working on it puts on their own lock. Only the person who put on a lock takes it off.
- A tag alone is a warning, not a barrier. Use a lock whenever the device can take one.
- At homes, this means breakers for water heaters, disposals and HVAC, plus gas shutoffs and water mains. Tell the homeowner, and tape a note on the panel so nobody flips it back on.
- Before you remove your lock: put the guards back, get your tools out, and make sure everyone is clear.''',
    links=reads('loto', 'loto_fact'),
    questions=[
        q('Who may remove your lock?', ['Anyone with a key', 'Only you', 'The homeowner', 'The first person done'], 1, 'Only the person who applied it.'),
        q('After isolating energy and locking out, you must:', ['Start work immediately', 'Verify it is dead by testing or trying to start it', 'Remove the lock', 'Leave'], 1, 'Verify before you trust it.'),
        q('Stored energy includes:', ['Springs, air pressure, water pressure, capacitors', 'Only electricity', 'Only gas', 'Nothing once it is off'], 0, 'Release or block all of it.'),
        q('A tag alone is:', ['As good as a lock', 'Only a warning', 'Not needed', 'Better than a lock'], 1, 'Use a lock whenever the device takes one.'),
        q('Two people working on the same unit should:', ['Share one lock', 'Each apply their own lock', 'Use no lock', 'Use only a tag'], 1, 'One lock per person.'),
    ])

add(title='Silica and dust', category='core', osha_ref='29 CFR 1926.1153',
    description='Cutting tile, concrete, stone, brick, fiber-cement and mortar without breathing the dust.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Concrete, brick, stone, tile, grout, mortar and fiber-cement siding contain crystalline silica. Breathing the fine dust causes silicosis, lung cancer and kidney disease, and the damage is permanent.
- OSHA's silica rule (1926.1153) has a Table 1 that lists exactly how to control dust for each tool. Usually that means water, or a shroud with a vacuum that has a filter and the right airflow.
- Wet cutting: keep water flowing onto the blade the whole time you're cutting.
- Vacuum dust collection: use the tool's shroud with a vacuum that has a high-efficiency filter and a filter-cleaning system.
- Never dry sweep or use compressed air to clean silica dust. Use a HEPA vacuum or wet methods.
- Some Table 1 tasks also need a respirator, especially indoors or for long cuts. Check the table for the tool and how long you'll use it.
- The company keeps a written exposure control plan and names a competent person for silica.
- Fiber-cement siding: use a shear, or a saw with a dust collector.''',
    links=vids('silica_saw', 'silica_masonry', 'silica_grind', 'silica_tuck', 'silica_jack', 'silica_overview'),
    questions=[
        q('Which material contains crystalline silica?', ['Concrete and tile', 'Pine lumber', 'Copper pipe', 'Vinyl siding'], 0, 'Also brick, stone, grout, fiber-cement.'),
        q('How do you clean up silica dust?', ['Dry sweep', 'Compressed air', 'HEPA vacuum or wet methods', 'Leaf blower'], 2, 'Dry sweeping is not allowed where it can be avoided.'),
        q('Table 1 of the silica rule tells you:', ['Prices for tools', 'Dust controls and respirator needs for each tool', 'Who to hire', 'Paint colors'], 1, 'Follow it exactly.'),
        q('Wet cutting works only if:', ['You spray before cutting', 'Water flows on the blade the whole cut', 'It rained recently', 'You wear gloves'], 1, 'Continuous water feed.'),
        q('Silicosis is:', ['Curable with rest', 'Permanent lung damage', 'A skin rash', 'Only a smoker\'s disease'], 1, 'There is no cure.'),
    ])

add(title='Lead-safe work practices (EPA RRP)', category='core', osha_ref='40 CFR 745 (EPA RRP); 29 CFR 1926.62',
    description='Required before disturbing paint in homes and child-occupied buildings built before 1978.',
    renew_months=60, required_for_all=False, hands_on=True,
    lesson='''- Any home, or building where children spend time, that was built before 1978 may have lead paint. Lead dust harms kids' brains and adults' kidneys and nerves.
- EPA's RRP rule: the company must be an EPA certified firm, and a certified renovator runs any job that disturbs paint above the minor-repair amounts (more than 6 square feet inside, or 20 square feet outside, or any window replacement).
- The certified renovator course is a one-day class with hands-on practice. The refresher is due every 5 years, or every 3 years if the refresher was taken online with no hands-on part.
- Before work: give the homeowner the "Renovate Right" pamphlet. Set up containment with plastic sheeting and signs, and keep people out.
- Banned practices: open-flame burning, a heat gun at 1100°F or more, and power sanding or grinding without a HEPA shroud and vacuum.
- Clean up with a HEPA vacuum and wet wiping, then check with cleaning verification cards.
- Protect yourself: no eating, drinking or smoking in the work area. Wash your hands and face before you eat, and change clothes so you don't carry lead home to your family.''',
    links=reads('rrp', 'rrp_firm'),
    questions=[
        q('RRP rules apply to homes built before:', ['1950', '1978', '1990', '2000'], 1, 'Pre-1978 housing and child-occupied facilities.'),
        q('Which is a prohibited practice on lead paint?', ['Wet scraping', 'Open-flame burning', 'HEPA vacuuming', 'Misting'], 1, 'Also heat guns at 1100°F+ and unshrouded power sanding.'),
        q('How long is an RRP renovator certificate good for with a hands-on refresher?', ['1 year', '3 years', '5 years', 'Forever'], 2, '5 years (3 if the refresher had no hands-on part).'),
        q('To avoid taking lead home you should:', ['Wear work clothes home', 'Wash up and change clothes before leaving', 'Shake off dust in the truck', 'Eat in the work area'], 1, 'Take-home lead poisons families.'),
        q('Cleanup on an RRP job uses:', ['A shop vac and broom', 'HEPA vacuum, wet wiping and cleaning verification', 'Compressed air', 'A leaf blower'], 1, 'Then verify with cards.'),
    ])

add(title='Asbestos awareness', category='core', osha_ref='29 CFR 1926.1101',
    description='Recognizing materials that may contain asbestos in older buildings, and what to do.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- In buildings built in 1980 or earlier, OSHA presumes that pipe and boiler insulation and sprayed-on or troweled surfacing contain asbestos until a test shows otherwise.
- Other common suspects: popcorn ceilings, 9-by-9-inch floor tiles and black mastic, sheet vinyl backing, older joint compound and texture, transite (cement) siding and panels, vermiculite attic insulation, and duct wrap.
- Asbestos is dangerous once it's disturbed: cut, sanded, broken or drilled. The fibers cause asbestosis, lung cancer and mesothelioma, often 20 to 40 years later.
- If you suspect asbestos, don't touch it. Stop the work and call the office. Testing is done by a licensed inspector.
- Removal is done only by a licensed abatement contractor. We don't remove asbestos.
- Never dry sweep or vacuum suspect debris with a shop vac.''',
    links=reads('residential', 'digest'),
    questions=[
        q('OSHA presumes asbestos in some materials in buildings built in or before:', ['1960', '1980', '1995', '2010'], 1, 'PACM: buildings constructed no later than 1980.'),
        q('Which is a common asbestos suspect?', ['9x9 floor tiles and black mastic', 'New LVP flooring', 'PEX pipe', 'Fiberglass batts from 2015'], 0, 'Also popcorn ceilings, pipe wrap, vermiculite.'),
        q('You suspect asbestos in a ceiling you need to cut. You:', ['Cut slowly', 'Stop and call the office', 'Wet it and go', 'Wear a dust mask and go'], 1, 'Testing first, licensed abatement if positive.'),
        q('Asbestos is most dangerous when it is:', ['Painted over and left alone', 'Disturbed: cut, sanded, broken', 'In a sealed attic', 'Cold'], 1, 'Fibers release when disturbed.'),
        q('Who removes asbestos?', ['Any employee with a mask', 'A licensed abatement contractor', 'The homeowner', 'Us, on small jobs'], 1, 'We do not remove asbestos.'),
    ])

add(title='Respiratory protection', category='core', osha_ref='29 CFR 1926.103 / 1910.134',
    description='When a respirator is required, medical clearance, fit testing and care.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- When a respirator is required, for example certain silica tasks, spray foam or solvent work, OSHA's respirator rule applies.
- Before you use one: a medical evaluation, then a fit test on the exact make, model and size. You get fit tested again every year.
- A tight-fitting respirator needs a clean-shaven face where it seals. Beards and stubble break the seal.
- Do a user seal check, both positive and negative pressure, every time you put it on.
- N95 filtering facepieces stop dust only. They don't stop vapors, gases or low oxygen. Organic vapor cartridges are for solvents and paint, and they have to be changed on schedule.
- Clean, inspect and store your respirator clean and dry. Replace damaged parts.
- Wearing a dust mask voluntarily when it isn't required is fine. Ask the office for the OSHA voluntary-use handout.''',
    links=vids('respirators', 'fit_test'),
    questions=[
        q('Before using a required tight-fitting respirator you need:', ['Nothing', 'A medical evaluation and a fit test', 'Only a receipt', 'A beard'], 1, '1910.134(e) and (f).'),
        q('How often is fit testing repeated?', ['Never', 'Every year', 'Every 5 years', 'Only when it breaks'], 1, 'At least annually.'),
        q('An N95 protects against:', ['Solvent vapors', 'Dust particles', 'Low oxygen', 'Carbon monoxide'], 1, 'Particles only.'),
        q('A beard under the seal:', ['Is fine', 'Breaks the seal', 'Improves comfort and fit', 'Only matters for N95'], 1, 'Clean-shaven at the seal.'),
        q('Each time you put on the respirator you do a:', ['Fit test', 'User seal check', 'Medical exam', 'Nothing'], 1, 'Positive and negative pressure checks.'),
    ])

add(title='Heat and cold stress', category='core', osha_ref='OSH Act General Duty Clause; OSHA heat guidance',
    description='Working safely in Carolina summers, attics and crawlspaces, and in winter cold.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Water, rest, shade. Drink a cup of water about every 15 to 20 minutes when it's hot, even if you aren't thirsty.
- New workers, and anyone back from time off, are most at risk in their first days. Build up your time in the heat gradually.
- Attics can get far hotter than outside. Work attics early in the day, limit your time up there, take breaks, and use the buddy system.
- Heat exhaustion: heavy sweating, weakness, dizziness, headache, nausea. Move to a cool place, drink water, and loosen clothing.
- Heat stroke is an emergency: confusion, slurred speech, passing out, seizures, very high body temperature. Call 911 and cool them right away with water, ice or wet cloths.
- Cold: dress in layers, stay dry, and watch for shivering, confusion and numb or white skin (hypothermia and frostbite).''',
    links=vids('heat') + reads('heat', 'heat_guide'),
    questions=[
        q('In heat, drink water about:', ['Once at lunch', 'A cup every 15-20 minutes', 'Only when thirsty', 'Only energy drinks'], 1, 'Before you feel thirsty.'),
        q('Who is most at risk of heat illness?', ['Workers in their first days in the heat', 'Office staff', 'Anyone over 6 feet tall', 'Nobody in the morning'], 0, 'Acclimatize gradually.'),
        q('Confusion and slurred speech in the heat mean:', ['Tiredness, keep going', 'Possible heat stroke: call 911 and cool them', 'Lunch time', 'Dehydration only'], 1, 'Heat stroke is life-threatening.'),
        q('The best time to work in an attic in summer is:', ['2 pm', 'Early morning', 'Any time', 'Late afternoon'], 1, 'Limit time and use a buddy.'),
        q('The three heat basics are:', ['Water, rest, shade', 'Coffee, music, speed', 'Salt pills only', 'Gloves, glasses, boots'], 0, 'OSHA\'s campaign words.'),
    ])

add(title='Fire prevention and hot work', category='core', osha_ref='29 CFR 1926 Subpart F (1926.150-152), 1926.352',
    description='Extinguishers, flammable liquids, soldering, torches and grinding near combustibles.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Keep a fire extinguisher (2A or higher) close by. On a jobsite you should never have to walk more than 100 feet to reach one. Keep one in every truck.
- PASS: Pull the pin, Aim at the base of the fire, Squeeze the handle, Sweep side to side. If it isn't out quickly, get out and call 911.
- Hot work (torches, soldering, grinding, welding): move combustibles away or cover them with fire blankets, and keep water or an extinguisher in hand.
- Keep a fire watch during hot work and for at least an hour after you stop (NFPA 51B; OSHA's floor is 30 minutes). Fires often start inside walls and smolder.
- Store and carry gasoline and solvents only in approved safety cans. No smoking near flammables.
- Oily or stain-soaked rags can catch fire on their own. Lay them flat to dry outside, or keep them in a closed metal can with water.
- Never block exits or electrical panels.''',
    links=reads('welding', 'digest'),
    questions=[
        q('PASS stands for:', ['Push, Aim, Spray, Stop', 'Pull, Aim, Squeeze, Sweep', 'Pull, Ask, Shout, Save', 'Point, Activate, Spray, Swirl'], 1, 'Aim at the base of the fire.'),
        q('After soldering near framing, keep a fire watch for at least:', ['5 minutes', '1 hour (OSHA minimum 30 minutes)', 'Until lunch', 'Not needed'], 1, 'Hidden fires smolder in walls.'),
        q('Oily stain rags should be:', ['Balled up in a trash bag', 'Laid flat to dry or kept in a closed metal can with water', 'Left in the truck', 'Burned indoors'], 1, 'They can self-ignite.'),
        q('Gasoline is carried in:', ['A milk jug', 'An approved safety can', 'A bucket', 'Any bottle'], 1, '1926.152.'),
        q('Max travel distance to an extinguisher on a jobsite:', ['100 feet', '500 feet', '1 mile', 'In the truck is always enough'], 0, '1926.150(c)(1).'),
    ])

add(title='Struck-by and caught-between hazards', category='core', osha_ref='29 CFR 1926.600-602, 1926.651; OSHA Focus Four',
    description='Vehicles, equipment, falling objects, flying debris, and getting pinned or crushed.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Struck-by: hit by vehicles or equipment, falling tools and materials, or flying debris from saws, grinders and nail guns.
- Wear a high-visibility vest around traffic and equipment. Make eye contact with operators, and never walk behind a backing vehicle.
- Stay out of blind spots and the swing radius of excavators and loaders. If you can't see the operator's eyes, they can't see you.
- Secure tools and materials when working overhead. Use toe boards and barricade the area below.
- Caught-in or between: getting pinned between equipment and a wall, pulled into rotating parts, or buried in a trench collapse.
- Never put yourself between a moving machine and a fixed object.
- Keep loose clothing, long hair and jewelry away from spinning parts.
- Secure loads on trucks and trailers. Shifting loads hurt people at both ends of the trip.''',
    links=vids('backover') + reads('struckby', 'caught'),
    questions=[
        q('If you cannot see the equipment operator\'s eyes:', ['They can see you', 'They probably cannot see you', 'It is safe to pass', 'Honk'], 1, 'Stay out of blind spots.'),
        q('When working overhead, protect people below by:', ['Yelling occasionally', 'Securing tools and barricading the area below', 'Working faster', 'Nothing'], 1, 'Falling objects kill.'),
        q('Which is a caught-between hazard?', ['Standing between a backing truck and a wall', 'Wearing safety glasses', 'Using a GFCI', 'Drinking water'], 0, 'Never stand between moving and fixed objects.'),
        q('Near traffic and equipment you should wear:', ['Dark clothing', 'A high-visibility vest', 'Headphones', 'Nothing special'], 1, 'Be seen.'),
        q('Loose clothing near a spinning drill:', ['Is fine', 'Can get caught and pull you in', 'Keeps you cool', 'Is required'], 1, 'Secure clothing, hair and jewelry.'),
    ])

add(title='Excavation and trenching', category='core', osha_ref='29 CFR 1926 Subpart P (1926.650-652)',
    description='Digging for footings, drains, gas, water and sewer lines without a cave-in.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Call 811 before you dig, at least 3 working days ahead in both SC and NC. Hand-dig near the marked utilities.
- A cubic yard of soil can weigh as much as a car. Cave-ins happen without warning.
- Trenches 5 feet deep or more need a protective system (sloping, benching, shoring or a trench box) unless they're entirely in stable rock. At 20 feet or more, it has to be designed by an engineer.
- At 4 feet deep or more, you need a ladder, ramp or stairway within 25 feet of travel for every worker.
- Keep spoil piles and equipment at least 2 feet back from the edge.
- A competent person inspects the trench every day before work and after rain. Water in a trench is a warning sign.
- Test the air in trenches over 4 feet deep wherever a hazardous atmosphere could build up, such as near sewers or fuel.
- Never get in an unprotected trench, not even "for a minute".''',
    links=vids('trench1', 'trench2', 'trenching', 'soil') + reads('trench', 'trench_book'),
    questions=[
        q('At what depth is a protective system (box, shoring, sloping) required?', ['2 feet', '5 feet', '10 feet', '20 feet'], 1, 'Unless the trench is in stable rock.'),
        q('Spoil piles must be kept at least how far from the edge?', ['6 inches', '2 feet', '10 feet', 'Anywhere'], 1, '1926.651(j)(2).'),
        q('In a trench 4 feet or deeper, a way out must be within:', ['25 feet of travel', '100 feet', '50 yards', 'Not required'], 0, 'Ladder, ramp or stairway.'),
        q('Before digging you must:', ['Call 811', 'Ask a neighbor', 'Dig fast', 'Nothing on private property'], 0, 'At least 3 working days ahead.'),
        q('Who inspects a trench daily?', ['A competent person', 'The homeowner', 'Nobody', 'The newest worker'], 0, 'And after rain or other changes.'),
    ])

add(title='Confined spaces', category='core', osha_ref='29 CFR 1926 Subpart AA (1926.1200-1213)',
    description='Crawlspaces, attics, pits, tanks, vaults and sewers: when a space becomes a permit space.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''- A confined space is big enough to get into, has limited ways in or out, and isn't meant for people to stay in. Examples are crawlspaces, attics, sump pits, manholes and tanks.
- It becomes a permit-required space if it has a hazardous atmosphere, could engulf you, has a shape that could trap you, or has another serious hazard.
- Never enter a permit space unless the company has a permit program for it: atmosphere testing, ventilation, an attendant outside, and a rescue plan.
- Test the air in this order: oxygen first, then flammable gases, then toxic gases.
- Never run gas engines or generators in or near a crawlspace.
- Most people who die in confined spaces are would-be rescuers. Never go in after someone. Call 911.''',
    links=vids('co') + reads('confined_res', 'confined_faq'),
    questions=[
        q('Which is a confined space?', ['An open garage', 'A crawlspace or sump pit', 'A living room', 'A porch'], 1, 'Limited entry/exit, not for continuous occupancy.'),
        q('Atmosphere testing order:', ['Toxic, flammable, oxygen', 'Oxygen, flammable, toxic', 'Flammable, toxic, oxygen', 'Any order'], 1, 'Oxygen first.'),
        q('A coworker collapses in a pit. You:', ['Go in after them', 'Call 911 and do not enter', 'Throw water', 'Run a generator for air'], 1, 'Most victims are would-be rescuers.'),
        q('A space becomes "permit-required" when it has:', ['Paint', 'A hazardous atmosphere, engulfment or entrapment hazard', 'Insulation', 'A light'], 1, 'Or another serious hazard.'),
        q('Running a generator in a crawlspace:', ['Is safe with a fan', 'Can kill with carbon monoxide', 'Is fine for an hour', 'Is required'], 1, 'Never.'),
    ])

add(title='Material handling and back safety', category='core', osha_ref='29 CFR 1926.25, 1926.250',
    description='Lifting, carrying, stacking and housekeeping without sprains, strains or trips.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''- Sprains and strains are the most common injuries in our work.
- Plan the lift. Test the weight, clear the path, and get help or use a dolly, cart or lift for heavy or awkward loads like drywall, water heaters and doors.
- Lift with your legs, keep the load close, and turn with your feet, not your waist.
- Stack materials so they can't slide, fall or collapse. Keep stacks away from edges.
- Housekeeping: keep walkways clear, and pull or bend over nails in scrap lumber. Cords and hoses go out of traffic paths.
- Rotate tasks and take short breaks on repetitive work like laying tile or pulling wire.''',
    links=vids('stone', 'cables') + reads('residential'),
    questions=[
        q('Best way to lift:', ['Bend at the waist', 'Lift with legs, keep the load close, turn with your feet', 'Twist to save time', 'Jerk it up fast'], 1, 'Protect your back.'),
        q('A 50-gallon water heater should be moved:', ['By one person', 'With a dolly and a helper', 'By rolling it on its side down stairs', 'By dragging'], 1, 'Use help and equipment.'),
        q('Nails sticking out of scrap lumber should be:', ['Left', 'Pulled or bent over', 'Painted', 'Covered with tape'], 1, 'Stepping on nails is a common injury.'),
        q('Material stacks should be:', ['Stable and secured', 'As tall as possible', 'Near edges', 'In walkways'], 0, '1926.250(a).'),
        q('The most common injuries in construction trades are:', ['Burns', 'Sprains and strains', 'Bee stings', 'Frostbite'], 1, 'Plan every lift.'),
    ])

add(title='First aid, CPR and bloodborne pathogens', category='core', osha_ref='29 CFR 1926.50; 1910.1030',
    description='Responding until help arrives, and handling blood safely.',
    renew_months=24, required_for_all=False, hands_on=True,
    lesson='''- OSHA requires a person with a valid first aid certificate on site when medical help is not close by. Keep each truck's first aid kit stocked and check it weekly.
- Post or save the emergency numbers and the job address before you start.
- First aid/CPR certification is a hands-on class (Red Cross, American Heart Association or similar). Cards are usually good for 2 years.
- Bloodborne pathogens: treat all blood as infectious. Wear gloves, use a CPR barrier, wash your hands, and bag bloody materials.
- Report any contact with someone else's blood the same day. The company offers the hepatitis B vaccine to employees named as first aid providers.''',
    links=reads('digest'),
    questions=[
        q('First aid kits should be checked:', ['Yearly', 'Weekly', 'Never', 'Only after use'], 1, '1926.50(d)(2).'),
        q('Treat all blood as:', ['Safe', 'Potentially infectious', 'Only a problem if visible', 'Clean if it is a coworker\'s'], 1, 'Universal precautions.'),
        q('Before helping someone who is bleeding, put on:', ['Gloves', 'Sunglasses', 'Hearing protection', 'A hard hat'], 0, 'And use a CPR barrier for breaths.'),
        q('First aid/CPR cards usually last:', ['6 months', '2 years', '10 years', 'For life'], 1, 'Renew on time.'),
        q('Contact with someone else\'s blood should be reported:', ['The same day', 'Next month', 'Never', 'Only if you feel sick'], 0, 'Early follow-up matters.'),
    ])

add(title='Driving and vehicle safety', category='core', osha_ref='29 CFR 1926.601',
    description='Company trucks, personal vehicles on the job, trailers and backing up.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''- Wear your seat belt, and no phone use while driving. Pull over to call the office.
- Walk around before you drive: check tires, lights, brakes, the load and the hitch.
- Backing: back in when you park. Use a spotter or get out and look whenever your view is blocked.
- Secure ladders on the rack, along with materials and tools, so nothing can fly off or shift.
- Trailers: use the safety chains crossed under the tongue, connect the lights, and know your trailer's weight limits.
- Report every accident and every ticket in a company vehicle the same day.''',
    links=vids('backover'),
    questions=[
        q('Phone use while driving is:', ['OK at red lights', 'Not allowed: pull over', 'OK if hands-free texting', 'OK on back roads'], 1, 'Company rule.'),
        q('When you cannot see behind you while backing:', ['Back slowly', 'Use a spotter or get out and look', 'Honk and go', 'Use the radio'], 1, 'Back-overs kill.'),
        q('Trailer safety chains should be:', ['Dragging', 'Crossed under the tongue and attached', 'Removed', 'Tied to the bumper'], 1, 'They catch the tongue if the hitch fails.'),
        q('A company-vehicle accident should be reported:', ['The same day', 'At the end of the month', 'Only if there is damage over $1,000', 'Never'], 0, 'Always same day.'),
        q('Ladders on a rack must be:', ['Loose', 'Secured so they cannot shift or fly off', 'Hanging off the back unmarked', 'Carried by hand'], 1, 'Secure every load.'),
    ])

add(title='OSHA 10-hour construction card', category='core', osha_ref='OSHA Outreach Training Program',
    description='The OSHA 10-hour construction class from an OSHA-authorized trainer. Upload the card. OSHA 30-hour is recommended for leads and foremen.',
    renew_months=None, required_for_all=False, hands_on=True,
    lesson='''- OSHA's Outreach Training Program teaches the basics of construction safety. The 10-hour class is for workers. The 30-hour class is for supervisors.
- Take it only from an OSHA-authorized trainer or online provider. The card comes from OSHA through the trainer.
- OSHA cards don't expire, but many commercial sites and general contractors want one from the last 5 years.
- Upload a photo of the card on your employee file. This training is marked done when the card is on file.''',
    links=reads('outreach', 'outreach_faq'),
    questions=[])

# ======================= EQUIPMENT =======================
add(title='Aerial lifts (boom lifts)', category='equipment', osha_ref='29 CFR 1926.453, 1926.454; ANSI/SAIA A92.22 and A92.24',
    description='Articulating and telescopic boom lifts and bucket trucks.',
    renew_months=36, required_for_all=False, hands_on=True,
    lesson='''- Only trained and authorized people may run a lift. Training includes hands-on familiarization on the exact model you'll use.
- Before each use: inspect the lift and test the controls (ground and platform), emergency lowering, tires, outriggers, alarms and placards. Check the work area for slopes, holes, soft ground and overhead lines.
- Wear a full-body harness with a lanyard attached to the anchor on the boom or basket. Never tie off to a nearby pole or structure.
- Stand firmly on the basket floor. Never sit or climb on the rails, and never use planks or ladders in the basket.
- Never go over the rated load (people plus tools plus materials), and never use the lift as a crane.
- Set the brakes, and use outriggers or stabilizers on pads where the lift has them. Chock the wheels on an incline.
- Keep at least 10 feet from power lines (up to 50 kV), counting the basket, the boom, and anything you're holding.
- Don't run the lift in high winds above the maker's limit, or during a storm.''',
    links=reads('aerial_etool', 'aerial_fact', 'aerial_std'),
    questions=[
        q('In a boom lift, your lanyard attaches to:', ['A nearby pole', 'The anchor on the boom or basket', 'The guardrail of a building', 'Nothing'], 1, '1926.453(b)(2)(v).'),
        q('Before each use you must:', ['Test the controls and inspect the lift', 'Only check fuel', 'Nothing if it worked yesterday', 'Wash it'], 0, '1926.453(b)(2)(i).'),
        q('To reach higher in the basket you may:', ['Stand on the rail', 'Use a ladder in the basket', 'Lower and reposition the lift', 'Stand on a bucket'], 2, 'Feet stay on the floor.'),
        q('Clearance from a power line up to 50 kV:', ['3 feet', '10 feet', '20 inches', 'None if insulated'], 1, 'Including tools and materials.'),
        q('Who may operate an aerial lift?', ['Anyone', 'Only trained, authorized people familiar with that model', 'Any adult', 'The homeowner'], 1, 'Training plus familiarization.'),
        q('Using a boom lift to lift materials like a crane is:', ['Fine', 'Not allowed unless the maker approves', 'Required', 'Fine under 500 lb'], 1, 'Follow the manufacturer.'),
    ])

add(title='Scissor lifts', category='equipment', osha_ref='29 CFR 1926.451-454 (scaffolds); ANSI/SAIA A92.22 and A92.24',
    description='Electric and rough-terrain scissor lifts. OSHA treats them as mobile scaffolds.',
    renew_months=36, required_for_all=False, hands_on=True,
    lesson='''- OSHA treats scissor lifts as mobile scaffolds. The guardrails are your fall protection, so keep them in place and the gate or chain closed.
- Train on the model you'll use, and inspect it before every shift: controls, emergency stop and lowering, guardrails, tires, pothole guards and alarms.
- Only use it on firm, level ground within the maker's slope limit. Watch for holes, drop-offs, soft soil and floor openings.
- Never stand on the guardrails or mid-rails, or use a ladder or bucket on the platform.
- Look up before you raise it. Overhead beams, joists and door frames can crush you against the controls.
- Don't drive raised unless the maker allows it, and then only slowly on level ground.
- Stay within the rated load, and don't run outdoors in winds above the maker's limit.
- Stay at least 10 feet from overhead power lines.''',
    links=reads('scissor_card', 'scissor_etool'),
    questions=[
        q('OSHA treats a scissor lift as a:', ['Crane', 'Mobile scaffold', 'Forklift', 'Ladder'], 1, 'So the scaffold rules apply.'),
        q('Your main fall protection on a scissor lift is:', ['The guardrails', 'A rope', 'Holding on', 'A hard hat'], 0, 'Keep the gate closed.'),
        q('Before raising the platform you should:', ['Look up for overhead crush hazards', 'Close your eyes', 'Stand on the rail', 'Remove the guardrails'], 0, 'Crush injuries against controls happen fast.'),
        q('To reach higher, you may:', ['Stand on the mid-rail', 'Use a ladder on the deck', 'Lower and reposition, or use a taller lift', 'Stack buckets'], 2, 'Never climb the rails.'),
        q('Scissor lifts should be used on:', ['Any slope', 'Firm, level ground within maker limits', 'Mud', 'Next to floor openings'], 1, 'Tip-overs kill.'),
    ])

add(title='Forklifts and telehandlers', category='equipment', osha_ref='29 CFR 1926.602(c)-(d); 1910.178(l)',
    description='Warehouse forklifts and rough-terrain telehandlers on commercial jobs and at supply yards.',
    renew_months=36, required_for_all=False, hands_on=True,
    lesson='''- OSHA requires three parts: classroom instruction, hands-on practice, and an evaluation of you operating at the workplace. You're re-evaluated at least every 3 years, and sooner after an accident, a near miss, unsafe driving, or a switch to a different type of truck.
- Nobody under 18 may operate a forklift.
- Check the machine before each shift: forks, chains, hydraulics, tires, brakes, steering, horn, lights and the seat belt. Take it out of service if anything is wrong.
- Wear the seat belt. If it starts to tip, stay in the seat, hold on, and lean away from the tip.
- Travel with the load low and tilted back. Look in the direction you're going. If the load blocks your view, drive in reverse.
- On ramps, keep the load on the uphill side. Never turn on a slope.
- No riders. Never lift a person on the forks unless you're using an approved, secured work platform.
- Telehandlers: use the load chart for the boom angle and extension, set the outriggers where required, and level the frame before you raise the load.''',
    links=reads('forklift', 'forklift_training', 'forklift_preop'),
    questions=[
        q('Forklift operator performance must be re-evaluated at least every:', ['Year', '3 years', '5 years', 'Never'], 1, '1910.178(l)(4)(iii).'),
        q('If a forklift starts to tip over you should:', ['Jump off', 'Stay in the seat, hold on, lean away', 'Grab the overhead guard outside', 'Raise the load'], 1, 'Jumping is how people get crushed.'),
        q('Travel with the load:', ['Raised high for visibility', 'Low and tilted back', 'Tilted forward', 'Off the forks'], 1, 'Keeps it stable.'),
        q('On a ramp with a load, the load faces:', ['Downhill', 'Uphill', 'Sideways', 'Does not matter'], 1, 'Load upgrade.'),
        q('Lifting a coworker on bare forks is:', ['Fine for a minute', 'Never allowed: use an approved secured platform', 'Fine if they hold on', 'Fine below 6 feet'], 1, 'No riders.'),
        q('Forklift training must include:', ['Only a video', 'Classroom, hands-on practice and a workplace evaluation', 'Only reading the manual', 'Nothing for experienced people'], 1, '1910.178(l)(2).'),
    ])

add(title='Heavy equipment (skid steers, mini excavators, backhoes)', category='equipment', osha_ref='29 CFR 1926.600, 1926.602(a), 1926.1000; 1926.21(b)(2)',
    description='Compact loaders, mini excavators, backhoes and trailers on residential and commercial sites.',
    renew_months=36, required_for_all=False, hands_on=True,
    lesson='''- Only trained and authorized operators. Read the operator's manual and get hands-on time on that machine before you work with it.
- Walk around the machine before you start: leaks, tracks or tires, attachments, pins, lights, alarms, the seat belt and the ROPS or cab.
- Wear the seat belt, and keep the lap bar or seat bar down. Never bypass an interlock.
- Mount and dismount with 3 points of contact, facing the machine. Never jump.
- Equipment with a blocked rear view needs a working backup alarm or a spotter. Keep people out of the swing radius and the travel path. Barricade them out if you need to.
- Call 811 before you dig, and hand-dig near the marked utilities.
- Never lift or carry people in a bucket. Don't work under a raised bucket or arm unless it's blocked.
- Parking: lower the bucket or blade to the ground, set the brake, shut it down, and chock it on a slope.
- Trailering: load on level ground, center the weight, and chain the machine at four points. Check the trailer and tow vehicle ratings.''',
    links=vids('backover', 'trenching') + reads('struckby', 'caught', 'skidsteer'),
    questions=[
        q('Equipment with an obstructed rear view needs:', ['A louder radio', 'A working backup alarm or a spotter', 'Nothing', 'A flag'], 1, '1926.602(a)(9).'),
        q('When parking a skid steer:', ['Leave the bucket raised', 'Lower the bucket to the ground, set the brake, shut it off', 'Leave it running', 'Park on a slope unchocked'], 1, '1926.600(a)(3).'),
        q('Riding in an excavator bucket is:', ['Fine for short trips', 'Never allowed', 'Fine with a harness', 'Allowed for the operator only'], 1, 'Buckets are not man-lifts.'),
        q('Getting off the machine you should:', ['Jump down', 'Use 3 points of contact, facing the machine', 'Slide off the track', 'Step backward without looking'], 1, 'Falls from equipment are common.'),
        q('Before digging with a mini excavator:', ['Call 811', 'Ask the homeowner where the lines are', 'Dig carefully', 'Nothing'], 0, 'Mark utilities first.'),
        q('The seat bar interlock on a skid steer:', ['May be tied up to save time', 'Must never be bypassed', 'Is optional', 'Only matters on slopes'], 1, 'It stops the arms and drive when you leave the seat.'),
    ])

# ======================= TRADES =======================
add(title='Electrical trade work', category='trade', osha_ref='29 CFR 1926 Subpart K (1926.400-449), 1926.417; NFPA 70E',
    description='For employees doing electrical work under a licensed electrician: devices, fixtures, low-voltage, rough-in.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Company rule: panel work, service changes and new circuits are done by our licensed electrician. You do only the electrical work you're trained, assigned and (where the state requires it) licensed to do.
- De-energize first. Turn off and lock out the breaker, tag it, and tape a note on the panel. Then test before you touch with a meter you've checked on a known live source.
- Shared neutrals and multi-wire circuits can be live even when "your" breaker is off. Test every conductor.
- Use insulated tools rated for the voltage. Wear safety glasses, and arc-rated clothing where the work calls for it (NFPA 70E).
- Ground and GFCI: never defeat a ground. Install GFCI and AFCI protection where the code requires it.
- Box fill, connections, torque: follow the device instructions. Loose connections cause fires.
- Attics and crawlspaces: watch for heat, nails, and damaged old wiring (knob-and-tube, aluminum branch circuits). Report them; don't disturb them.''',
    links=vids('panel') + reads('electr', 'electr_book', 'loto'),
    questions=[
        q('With the breaker off, the circuit:', ['Is safe for sure', 'Must still be tested before you touch it', 'Is safe if the light is off', 'Can be worked live'], 1, 'Shared neutrals and mislabeled panels.'),
        q('A meter is checked on a known live source:', ['Never', 'Before and after testing the circuit', 'Once a year', 'Only if it beeps'], 1, 'Live-dead-live.'),
        q('Who does panel work and new circuits for our company?', ['Any trained helper', 'Our licensed electrician', 'The homeowner', 'The plumber'], 1, 'Company rule.'),
        q('Multi-wire branch circuits can:', ['Never be live', 'Have a live neutral with one breaker off', 'Only be 240 V', 'Be ignored'], 1, 'Test every conductor.'),
        q('Arc-rated clothing requirements come from:', ['NFPA 70E', 'The paint store', 'Nowhere', 'The homeowner'], 0, 'Electrical safety in the workplace.'),
    ])

add(title='Plumbing', category='trade', osha_ref='29 CFR 1926 Subparts F, J, P, AA; 1926.59',
    description='Supply and drain work, water heaters, gas appliances, soldering and crawlspaces.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Before you cut a pipe, shut off and drain the water, and check for electrical bonding and nearby wiring.
- Soldering and brazing: lead-free solder only on drinking water lines. Use a heat shield and keep a spray bottle and extinguisher close. Keep a fire watch after torch work.
- PVC and ABS primer and cement are flammable and give off vapors. Ventilate the area and keep flames away.
- Water heaters: turn off the gas or the breaker, and lock it out. The T&P relief valve and discharge line must be installed correctly. Scald hazard: drain carefully.
- Gas lines: leak test with soap solution or an approved detector, never a flame. If you smell gas, get out and call the gas company.
- Sewage: wear gloves and eye protection, and wash before you eat. Hepatitis A and bacteria are real hazards.
- Crawlspaces: confined-space rules, no gas engines, and watch for wiring, pests and sharp objects.
- Trenches for sewer and water lines: call 811. Trenches 5 feet or deeper need protection.''',
    links=vids('trenching') + reads('confined_res', 'sewer', 'trench'),
    questions=[
        q('Solder used on drinking water lines must be:', ['50/50 lead', 'Lead-free', 'Any', 'Acid core'], 1, 'Lead-free on potable water.'),
        q('How do you check a gas fitting for leaks?', ['With a lighter', 'Soap solution or an approved detector', 'By smell only', 'With a candle'], 1, 'Never a flame.'),
        q('After sweating copper near framing:', ['Leave right away', 'Keep a fire watch', 'Spray solvent', 'Close the wall'], 1, 'Hidden fires smolder.'),
        q('PVC cement fumes:', ['Are harmless', 'Are flammable: ventilate and keep flames away', 'Help the joint dry', 'Only matter outside'], 1, 'Read the SDS.'),
        q('Working with sewage you should:', ['Eat lunch in the crawlspace', 'Wear gloves and eye protection and wash before eating', 'Skip gloves for grip', 'Rinse with the hose only'], 1, 'Biological hazards.'),
    ])

add(title='Welding, cutting and brazing', category='trade', osha_ref='29 CFR 1926 Subpart J (1926.350-354)',
    description='Stick, MIG and torch work: cylinders, fire prevention, fumes and shock.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Compressed gas cylinders: store and move them upright, secured, with the valve caps on. Keep oxygen at least 20 feet from fuel gas, or separate them with a 5-foot-high fire wall.
- Never use oxygen to blow off dust or clothing. Oil and grease near oxygen can explode.
- Before hot work: move combustibles or cover them, and have an extinguisher ready. Post a fire watch where sparks could reach combustibles, and keep watching after you finish.
- Fumes: ventilate. Galvanized, painted and coated metals give off toxic fumes, so use local exhaust or a respirator.
- Eyes and skin: wear a helmet with the right shade, plus safety glasses under it, flame-resistant clothing, and gloves. Shield others from the arc flash.
- Electric shock: dry gloves and clothing. Never stand in water. Check leads and the ground clamp, and ground the workpiece.
- Containers that held fuel or chemicals must be cleaned and made safe before cutting.''',
    links=vids('welder_shock') + reads('welding_j', 'welding'),
    questions=[
        q('Oxygen and fuel-gas cylinders in storage must be separated by:', ['5 feet', '20 feet or a 5-foot-tall fire wall', '1 foot', 'Nothing'], 1, '1926.350(a)(10).'),
        q('Cylinders are stored:', ['Lying down', 'Upright and secured with caps on', 'Loose in the truck', 'Near heat'], 1, 'Valve damage can launch a cylinder.'),
        q('Using oxygen to blow dust off your clothes:', ['Is fine', 'Can cause clothes to burst into flames', 'Cools you down', 'Saves time'], 1, 'Oxygen-enriched fabric burns violently.'),
        q('Welding galvanized metal requires:', ['Nothing special', 'Ventilation or a respirator for zinc fumes', 'Gloves only', 'Water'], 1, 'Metal fume fever and worse.'),
        q('To avoid shock while welding:', ['Work in wet gloves', 'Keep gloves and clothes dry and never stand in water', 'Touch the electrode', 'Remove the ground clamp'], 1, 'The repair welder video shows why.'),
    ])

add(title='Painting and coatings', category='trade', osha_ref='29 CFR 1926.62, 1926.59, 1926.103, 1926 Subpart X',
    description='Interior and exterior painting, prep, spraying, stains and lead-safe work.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''- Pre-1978 homes: assume lead paint unless a test says otherwise. Follow EPA RRP: a certified renovator, containment, no open-flame burning or dry power sanding, and HEPA cleanup.
- Ladders and planks: follow the ladder rules. Use a fall protection plan for second-story exteriors.
- Ventilation: oil-based paints, stains, lacquers and strippers give off flammable and toxic vapors. Use fans, keep flames and pilot lights away, and read the SDS.
- Spraying: the overspray mist and solvents usually call for a respirator with organic-vapor cartridges plus a particulate prefilter. Some coatings (2-part, isocyanate) need supplied air, so check the SDS.
- Stain and oil rags can catch fire on their own. Lay them flat outside, or keep them in a closed metal can with water.
- Scrapers and blades: cut away from your body, and change blades often.
- Eye protection for overhead work and when spraying.''',
    links=vids('ladders', 'respirators') + reads('rrp', 'pictograms'),
    questions=[
        q('In a 1965 house, paint should be treated as:', ['Lead-free', 'Possibly lead: follow RRP', 'Safe to dry sand', 'Safe to burn off'], 1, 'Pre-1978.'),
        q('For spraying solvent-based coatings indoors you usually need:', ['Nothing', 'An organic-vapor respirator with prefilter (or per the SDS)', 'A paper dust mask only', 'Sunglasses'], 1, 'Check SDS Section 8.'),
        q('Oily stain rags should be:', ['Wadded in a bucket', 'Laid flat outside or kept in a closed metal can with water', 'Left in the sun in a pile', 'Stored in the truck cab'], 1, 'Spontaneous combustion.'),
        q('Near a gas furnace pilot while using solvent paint:', ['No problem', 'Vapors can ignite: turn off or keep away', 'Open a window and ignore', 'Use more paint'], 1, 'Flammable vapor.'),
        q('Dry power sanding of lead paint without HEPA shroud is:', ['Allowed', 'Prohibited', 'Allowed outside', 'Allowed if fast'], 1, 'RRP prohibited practice.'),
    ])

add(title='Drywall and finishing', category='trade', osha_ref='29 CFR 1926.250, 1926.451, 1926.1053, 1926.1153',
    description='Hanging, taping, mudding, sanding and texture.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''- Sheets are heavy and awkward: 4-by-12 half-inch boards weigh around 70 pounds or more. Team-lift, use a panel cart, and use a drywall lift for ceilings.
- Store sheets flat or leaned securely so stacks can't tip onto anyone.
- Stilts, benches and baker scaffolds: use guardrails on scaffolds, and lock the wheels. Keep floors clear of scraps and cords when you're on stilts.
- Sanding dust: use pole or vacuum sanders, wet sponging, and a dust mask or respirator. Some joint compounds and textures contain silica or other minerals, so check the SDS. Old joint compound (before about 1980) may contain asbestos: test before you sand or demo it.
- Mud mixers: use both hands and the side handle, and keep the paddle in the bucket. Sharp blades and screws: dispose of them safely.
- Rotary cutouts: before cutting, check behind the board for wires and pipes.''',
    links=vids('ladders') + reads('residential'),
    questions=[
        q('Best way to hang ceiling drywall:', ['One person, overhead', 'A drywall lift or a team', 'Standing on a bucket', 'Nail first, lift later'], 1, 'Protect your back and shoulders.'),
        q('Before sanding old joint compound in a 1970s house:', ['Sand away', 'Test for asbestos first', 'Use a leaf blower', 'Nothing'], 1, 'Older compounds may contain asbestos.'),
        q('Drywall dust control:', ['Dry sweep', 'Vacuum sanders, wet methods and a mask/respirator', 'Fans blowing it around', 'None needed'], 1, 'Check the SDS.'),
        q('On a baker scaffold you must:', ['Unlock the wheels', 'Lock the wheels and use guardrails as required', 'Stand on the guardrail', 'Move it while standing on it'], 1, 'Scaffold rules.'),
        q('Before a rotary cutout, check for:', ['Paint color', 'Wires and pipes behind the board', 'Nothing', 'Mud'], 1, 'Avoid shock and leaks.'),
    ])

add(title='Flooring and tile', category='trade', osha_ref='29 CFR 1926.1153, 1926.59, 1926.1101',
    description='Tile, hardwood, LVP, carpet and demolition of old floors.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''- Silica: cutting, grinding and drilling tile, stone and thinset makes silica dust. Use a wet saw, or a shroud with a vacuum, and follow Table 1.
- Old flooring: 9-by-9 tiles, black mastic and some sheet vinyl may contain asbestos. Test before you remove them, and stop and call the office if you suspect it.
- Adhesives, sealers and finishes: many are flammable or give off strong vapors. Ventilate, keep flames away, and read the SDS.
- Knees: wear knee pads, rotate tasks, and stand and stretch often.
- Floor sanders and edgers: wear hearing protection and use dust collection. Wood dust is an irritant and can cause cancer, so use a mask or respirator. Unplug the machine before changing paper.
- Utility knives: cut away from your body, retract the blade, and wear cut-resistant gloves.
- Floor nailers: point away from people, and disconnect the air hose before clearing a jam.''',
    links=vids('silica_saw', 'silica_masonry') + reads('residential'),
    questions=[
        q('Cutting porcelain tile dry with a grinder indoors without dust control:', ['Is fine', 'Creates silica dust: use wet cutting or a shroud with vacuum', 'Is required', 'Is fine with fans'], 1, 'Table 1.'),
        q('Before tearing out 9x9 tiles and black mastic:', ['Just scrape', 'Test for asbestos', 'Sand it', 'Burn it'], 1, 'Common asbestos materials.'),
        q('To protect your knees:', ['Kneel on tile', 'Knee pads and rotate tasks', 'Work faster', 'Nothing helps'], 1, 'Long-term damage.'),
        q('Before clearing a floor nailer jam:', ['Point it at a coworker', 'Disconnect the air hose', 'Fire it once', 'Hit it'], 1, 'Remove the energy.'),
        q('A utility knife should be:', ['Pulled toward you', 'Cut away from you and retracted after use', 'Left open on the floor', 'Used dull'], 1, 'Most common hand cut.'),
    ])

add(title='Framing: wood', category='trade', osha_ref='29 CFR 1926 Subpart M (1926.501(b)(13)), Subpart I, 1926.1053',
    description='Walls, floors, roofs, decks and trusses.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Fall protection at 6 feet or more on residential framing: guardrails, safety nets, or personal fall arrest. Cover floor holes, and guard stairwells and openings.
- Nail guns: use a full sequential trigger, and never bypass the safety. Keep your hand at least 12 inches from the nailing point. Watch for knots, metal and toe-nailing, which cause ricochets. Disconnect the air before clearing jams. Wear safety glasses, and the person next to you should too.
- Wall raising: have enough people, use wall jacks or bracing, keep your feet clear, and brace the walls right away.
- Trusses: follow the truss maker's bracing plan. Unbraced trusses fall like dominoes.
- Saws: keep the guards working. Support long boards. Keep your hands out of the blade path, and never reach under the shoe.
- Decks: proper ledger attachment and flashing, rated hangers, and guardrails at 36 inches minimum on homes (check the local code). Never stand on unsecured joists.''',
    links=vids('res_falls', 'leading_edge', 'floor_openings') + reads('nailgun_guide', 'falls_book'),
    questions=[
        q('Residential framing fall protection starts at:', ['6 feet', '10 feet', '15 feet', '25 feet'], 0, '1926.501(b)(13).'),
        q('Keep your free hand at least how far from the nailing point?', ['2 inches', '12 inches', '6 inches', 'Does not matter'], 1, 'NIOSH/OSHA nail gun guide.'),
        q('Unbraced roof trusses can:', ['Stand alone', 'Fall like dominoes', 'Only fall in wind', 'Be walked on'], 1, 'Follow the bracing plan.'),
        q('Before clearing a nail gun jam:', ['Disconnect the air', 'Fire it into the air', 'Hit it', 'Point it at your foot'], 0, 'Remove energy first.'),
        q('Who needs safety glasses when nailing?', ['Only the person nailing', 'Everyone nearby too', 'Nobody outdoors', 'Only in the morning'], 1, 'Ricochets travel.'),
    ])

add(title='Framing: steel (light-gauge and structural)', category='trade', osha_ref='29 CFR 1926 Subpart M; Subpart R (1926.750-761) for structural steel; 1926.352',
    description='Metal studs and track on commercial interiors, and awareness of structural steel erection rules.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''- Light-gauge steel studs and track have razor-sharp edges and burrs. Wear cut-resistant gloves and sleeves, and handle bundles with a helper.
- Cutting: snips, shears or a chop saw. Chop saws throw hot sparks and metal, so this is hot work. Move combustibles away, keep an extinguisher close, and wear a face shield over safety glasses plus hearing protection.
- Screw guns: watch for screws spinning off the steel, and don't hold the stud behind the screw point.
- Fall protection follows the usual construction rules. On a baker scaffold or lift, use the guardrails.
- Structural steel erection (beams, columns, joists, decking) is covered by OSHA Subpart R, which has its own fall protection, connector and decking rules. Don't do structural steel work until you've had Subpart R training and the job has a site-specific plan.
- Overhead: barricade below while installing headers and ceiling grids, and secure materials at heights.''',
    links=reads('welding', 'falls_book', 'digest'),
    questions=[
        q('Light-gauge steel studs require:', ['Bare hands for grip', 'Cut-resistant gloves', 'Nothing', 'Leather shoes'], 1, 'Edges and burrs cut deep.'),
        q('Cutting studs with a chop saw counts as:', ['Cold work', 'Hot work: sparks, fire watch, extinguisher nearby', 'Office work', 'Painting'], 1, 'Sparks start fires.'),
        q('Structural steel erection (beams, columns, decking) is covered by:', ['Subpart R, with its own training', 'Nothing', 'The paint rules', 'Only the building code'], 0, '1926.750-761.'),
        q('With a chop saw wear:', ['Sunglasses', 'Face shield over safety glasses and hearing protection', 'Nothing', 'Gloves only'], 1, 'Flying metal and noise.'),
        q('While others install overhead track, the area below should be:', ['Open', 'Barricaded', 'Used for breaks', 'Full of materials'], 1, 'Falling objects.'),
    ])


def sql_str(s):
    if s is None:
        return 'null'
    return "'" + str(s).replace("'", "''") + "'"


def merged():
    """The original catalog with the overhaul in trainings_more.py applied."""
    import trainings_commercial as C
    import trainings_more as M
    old_urls = {V[k][1]: k for k in M.V_MORE if k in V}
    allv = {**V, **M.V_MORE}
    allr = {**R, **M.R_MORE, **C.R_NEW}

    def link(key):
        if key.startswith('r:'):
            t, u = allr[key[2:]]; return {'title': t, 'url': u, 'kind': 'read'}
        if key in allv:
            t, u = allv[key]; return {'title': t, 'url': u, 'kind': 'video'}
        t, u = allr[key]; return {'title': t, 'url': u, 'kind': 'read'}

    def add_links(links, new):
        seen = {l['url'] for l in links}
        for l in new:
            if l['url'] not in seen:
                links.append(l); seen.add(l['url'])
        return links

    out = []
    for t in T:
        t = dict(t)
        links = []
        for l in t['links']:   # old osha.gov video pages -> the YouTube ids they embed
            k = old_urls.get(l['url'])
            links.append(link(k) if k else dict(l))
        ex = M.EXTRA.get(t['title'])
        if ex:
            t['lesson'] = '## The basics\n' + t['lesson'] + '\n' + ex['more']
            add_links(links, [link(k) for k in ex['videos']] + [link('r:' + k) for k in ex['reads']])
            t['questions'] = list(t['questions']) + ex['questions']
        keep = M.KEEP_VIDEOS.get(t['title'])
        if keep:
            urls = [allv[k][1] for k in keep]
            links = [l for l in links if l['kind'] != 'video'] + sorted([l for l in links if l['kind'] == 'video' and l['url'] in urls], key=lambda l: urls.index(l['url']))
            assert sum(l['kind'] == 'video' for l in links) == len(keep), t['title']
        # videos first, then reading
        t['links'] = [l for l in links if l['kind'] == 'video'] + [l for l in links if l['kind'] != 'video']
        out.append(t)
    unknown = set(M.EXTRA) - {t['title'] for t in T}
    assert not unknown, unknown
    for n in M.NEW + C.NEW:
        n = dict(n)
        links = add_links([], [link(k) for k in n['links']])
        n['links'] = [l for l in links if l['kind'] == 'video'] + [l for l in links if l['kind'] != 'video']
        out.append(n)
    # keep the tab order: core, equipment, trades
    order = {'core': 0, 'commercial': 1, 'equipment': 2, 'trade': 3}
    out.sort(key=lambda t: order[t['category']])
    for t in out:
        finish(t, C)
    return out


def finish(t, C):
    """Repeats dropped, the Dec 28 fixes applied, hands-on checklist and Spanish added."""
    title = t['title']
    drop = set(C.DROP.get(title, []))
    t['questions'] = [x for i, x in enumerate(t['questions']) if i not in drop]
    fix = C.FIX.get(title, {})
    for old, new in fix.get('replace', []):
        assert t['lesson'].count(old) == 1, (title, old)
        t['lesson'] = t['lesson'].replace(old, new)
    if fix.get('more'):
        t['lesson'] += '\n' + fix['more']
    for old, new in fix.get('qreplace', []):
        t['questions'] = [(a, [c.replace(old, new) for c in b], k, e) for a, b, k, e in t['questions']]
    t['questions'] = list(t['questions']) + fix.get('questions', [])
    t.update(fix.get('fields', {}))
    t['practical'] = C.PRACTICAL.get(title, C.GENERIC) if t['hands_on'] else []
    t['links'] = [dict(l) for l in t['links']]
    for l in t['links']:
        es = C.VIDEO_ES.get(l['url'].replace(YT, '')) if l['kind'] == 'video' else None
        if es:
            l['es'] = {'title': es[1], 'url': YT + es[0]}


def main():
    """Write supabase/migrations/20261228_training_catalog_v3_<n>.sql, split so each file is small enough to apply."""
    import spanish
    cat, es = merged(), spanish.load()
    titles = [t['title'] for t in cat]
    assert len(titles) == len(set(titles)), 'duplicate title'
    assert set(es) == set(titles), set(es) ^ set(titles)
    out = []
    for i, t in enumerate(cat, 1):
        assert all(l['url'].startswith('https://') for l in t['links']), t['title']
        assert t['questions'] or t['title'] == 'OSHA 10-hour construction card', t['title']
        e = es[t['title']]
        problems = spanish.check(t, e)
        assert not problems, (t['title'], problems)
        cols = {
            'sort': str(i), 'title': sql_str(t['title']), 'category': sql_str(t['category']), 'osha_ref': sql_str(t['osha_ref']),
            'description': sql_str(t['description']), 'renew_months': 'null::int' if t['renew_months'] is None else str(t['renew_months']),
            'required_for_all': str(bool(t['required_for_all'])).lower(), 'hands_on': str(bool(t['hands_on'])).lower(),
            'lesson': sql_str(t['lesson']), 'links': sql_str(json.dumps(t['links'], ensure_ascii=False)) + '::jsonb',
            'practical': sql_str(json.dumps(t['practical'], ensure_ascii=False)) + '::jsonb',
            'title_es': sql_str(e['title']), 'description_es': sql_str(e['description']), 'lesson_es': sql_str(e['lesson']),
        }
        names = ', '.join(cols)
        sets = ', '.join(f'{c} = v.{c}' for c in cols if c != 'title')
        parts = [f"""with v({names}) as (values ({', '.join(cols.values())})),
  up as (update public.safety_trainings s set {sets},
           topics = null, active = true, updated_at = now()
         from v where s.title = v.title returning s.id)
insert into public.safety_trainings ({names})
select * from v where not exists (select 1 from up);"""]
        if t['questions']:
            arr = lambda ch: 'array[' + ', '.join(sql_str(c) for c in ch) + ']'
            rows = [f"({k}, {sql_str(qq)}, {arr(ch)}, {ans}, {sql_str(ex)}, {sql_str(q2)}, {arr(c2)}, {sql_str(e2)})"
                    for k, ((qq, ch, ans, ex), (q2, c2, e2)) in enumerate(zip(t['questions'], e['questions']), 1)]
            untaken = (f"(select id from public.safety_trainings where title = {sql_str(t['title'])}) s "
                       "where not exists (select 1 from public.training_attempts a where a.training_id = s.id) "
                       "and not exists (select 1 from public.sub_training_attempts a where a.training_id = s.id)")
            parts.append(f"""delete from public.training_questions q using {untaken} and q.training_id = s.id;
insert into public.training_questions (training_id, sort, question, choices, answer, explain, question_es, choices_es, explain_es)
select s.id, x.*
from public.safety_trainings s, (values
  {(',' + chr(10) + '  ').join(rows)}
) as x(sort, question, choices, answer, explain, question_es, choices_es, explain_es)
where s.title = {sql_str(t['title'])}
  and not exists (select 1 from public.training_questions q where q.training_id = s.id);""")
        out.append('\n'.join(parts))
    files, size = [[]], 0
    for x in out:
        if files[-1] and size + len(x.encode()) > MAX_BYTES:
            files.append([]); size = 0
        files[-1].append(x); size += len(x.encode())
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'supabase', 'migrations')
    for old in glob.glob(os.path.join(folder, '20261228_training_catalog_v3_*.sql')):
        os.remove(old)
    for n, chunk in enumerate(files, 1):
        head = f"""-- Safety training catalog v3, part {n} of {len(files)}: 60 trainings, English and Spanish, with hands-on checklists.
-- Generated by tools/hr/trainings.py. Do not edit by hand. Run after 20261228_training_osha.sql, in order.
-- Safe to re-run: updates trainings by title and adds new ones. A training's test questions are replaced only if
-- nobody (employee or sub) has taken that test yet, so scores already on file keep matching their questions."""
        path = os.path.join(folder, f'20261228_training_catalog_v3_{n}.sql')
        with open(path, 'w', encoding='utf-8') as f:
            f.write('\n\n'.join([head, 'begin;', *chunk, 'commit;']) + '\n')
        print(os.path.basename(path), os.path.getsize(path))


if __name__ == '__main__':
    main()
