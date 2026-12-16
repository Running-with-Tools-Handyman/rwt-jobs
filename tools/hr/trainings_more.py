"""Training overhaul (Dec 16, 2026): more videos, deeper lessons, more questions, and new trainings.

STARTER CONTENT FOR THE OWNER TO REVIEW. Written from the OSHA construction standards (29 CFR 1926) and OSHA,
NIOSH and EPA guidance. It is not legal advice and does not replace hands-on training by a competent person.

Video rules: every video here is an official upload. Each YouTube id was checked on Dec 16, 2026 with YouTube's
oEmbed (title and channel come back from YouTube itself): "USDepartmentofLabor" is OSHA's parent department's
channel, "Centers for Disease Control and Prevention (CDC)" is NIOSH's parent agency. The osha.gov "v-Tools"
pages embed the same YouTube ids, so those are now played in the app too. Every YouTube video in a training's
links is REQUIRED: the test stays locked until the employee watches it in the app.
"""

YT = 'https://www.youtube.com/watch?v='


def q(question, choices, answer, explain):
    assert 0 <= answer < len(choices)
    return (question, choices, answer, explain)


# New or changed videos: key -> (title as published, url). Merged over trainings.V.
V_MORE = {
    # osha.gov v-Tools pages, now as the YouTube ids those pages embed (English versions)
    'reroofing': ('Falls in Construction: Reroofing', YT + '_2YFDJCXM74'),
    'soil': ('Excavations in Construction: Soil Classification', YT + 'o60TBPnrJgg'),
    'ladder_lines': ('Electrocution: Work Safely with Ladders Near Power Lines', YT + '4QcctfnUeOM'),
    'stone': ('Sprains and Strains in Construction: Laying Stone', YT + 'xPfR7tf9YU4'),
    'cables': ('Sprains and Strains in Construction: Pulling Cables', YT + 'XEqoGPZLZ8U'),
    'swing_crane': ('Struck-by Accidents in Construction: Swinging Cranes', YT + 'nZqNvyqkhXA'),
    'crane_lines': ('Prevent Electrocutions: Work Safely with Cranes near Power Lines', YT + 'Y2MwX738e1Y'),
    # OSHA (Department of Labor channel)
    'pfas': ('Stand Up for Safety and Health: Personal Fall Arrest Systems', YT + 'Ka9UKa_xYNU'),
    'five_falls': ('5 Ways to Prevent Workplace Falls', YT + 'Qpowg5Ynh0w'),
    'scaffold_collapse': ('Scaffolding Collapse, Welder Falls', YT + '47FgVsK64Hc'),
    'loto': ('Stand Up for Safety and Health: Lockout/Tagout', YT + 'aTOOegjstG0'),
    'cs_vent_fire': ('Improper Ventilation Causes Fire in Confined Space', YT + 'gMKuzopg5wc'),
    'cs_paint_fire': ('Painting in Confined Space Causes Fire', YT + 'BiXg9-X3Syo'),
    'silica_drill': ('Controlling Respirable Crystalline Silica: Handheld and Stand-Mounted Drills', YT + 'Yzo-sZ_PSic'),
    'crane_contact': ('Crane Boom Contacts Power Lines, Worker Electrocuted', YT + 'SFDKTfTXnGk'),
    'truck_crane': ('Truck Mounted Crane Crushes Rigger', YT + '5jHPFr-ETds'),
    'crane_super': ('Crane Safety Awareness for Site Superintendents', YT + 'v58VW9H2140'),
    'grinder': ('Workbench Grinder Wheel Explodes', YT + '2ou6HSwj-IU'),
    'weather': ('Keep Workers Safe in Severe Weather', YT + 'pum6C-BBQxk'),
    'resp_types': ('Respirator Types', YT + 'u_Dovk_khLw'),
    'resp_care': ('Maintenance and Care of Respirators', YT + 'CnF05owDxTI'),
    'resp_medical': ('Medical Evaluations for Workers Who Use Respirators', YT + '0PAuHfdVimk'),
    'complaint': ('Filing a Safety and Health Complaint with OSHA', YT + 'k70Ln7gRWDE'),
    'whistle': ('Letter from a Whistleblower', YT + 'pxZtt3hiA7M'),
    'flood': ('Keeping Cleanup Workers Safe after Midwest Floods and Tornadoes', YT + 'rLOlXazP3Qs'),
    'ergo': ('Ergonomic Programs That Work', YT + 'zepnlRFiSMQ'),
    'suicide': ('OSHA: 5 Things to Know about Suicide Prevention', YT + 'Eyorn7IyxGQ'),
    # NIOSH (CDC channel)
    'nailer': ('NIOSH: Know Your Nailer: Nail Gun Safety', YT + 'LPPgCnLKJaE'),
}

# New reading links (each page checked on Dec 16, 2026). Merged over trainings.R.
STD = 'https://www.osha.gov/laws-regs/regulations/standardnumber/1926/'
R_MORE = {
    'noise': ('OSHA: Occupational noise exposure', 'https://www.osha.gov/noise'),
    'suicide': ('OSHA: Preventing suicides in construction', 'https://www.osha.gov/preventingsuicides'),
    'cranes': ('OSHA: Crane, derrick and hoist safety', 'https://www.osha.gov/cranes-derricks'),
    'mold': ('OSHA: Mold', 'https://www.osha.gov/mold'),
    'concrete_std': ('29 CFR 1926 Subpart Q: Concrete and masonry', STD + '1926SubpartQ'),
    'demo_std': ('29 CFR 1926 Subpart T: Demolition', STD + '1926SubpartT'),
    'signs_std': ('29 CFR 1926 Subpart G: Signs, signals and barricades', STD + '1926SubpartG'),
    'tools_std': ('29 CFR 1926.302: Power-operated hand tools (incl. powder-actuated)', STD + '1926.302'),
    'epa608': ('EPA: Section 608 refrigerant rules (technician certification)', 'https://www.epa.gov/section608'),
    'emergency': ('OSHA: Emergency preparedness and response', 'https://www.osha.gov/emergency-preparedness'),
}

# Owner, Dec 16: trim the longest video lists to the most useful few (the others are still used in the
# trade trainings: reroofing/skylights in Roofing, leading edge in Framing, masonry saws and jackhammers in Concrete).
KEEP_VIDEOS = {
    'Fall protection': ['res_falls', 'pfas', 'five_falls', 'floor_openings'],
    'Silica and dust': ['silica_overview', 'silica_saw', 'silica_grind', 'silica_drill'],
}

# Deeper material for the existing trainings: title -> dict(more=lesson sections, videos=[keys],
# questions=[...]). The lesson sections are added under the original lesson; the questions are added
# after the original ones. q() tuples: (question, choices, index of right answer, why).
EXTRA = {}


def x(title, more, videos=(), reads=(), questions=()):
    EXTRA[title] = dict(more=more.strip('\n'), videos=list(videos), reads=list(reads), questions=list(questions))


x('New hire safety orientation', '''
## How our jobs are set up
- Before work starts, walk the job: where are the power lines, the panel, the water shutoff, the gas meter, and the nearest hospital or urgent care?
- Every job has a person in charge. On small jobs that's whoever the office named. They're the one who can stop work, call the office, and make safety calls.
- Keep the work area separate from the family or tenants: close it off, keep kids and pets out, and never leave tools, blades or chemicals where they can reach them.
## Reporting and records
- OSHA has its own rules for recording work injuries (29 CFR 1904). The office keeps those records, and you can ask to see them.
- You can file a safety complaint with OSHA yourself, and the law (Section 11(c) of the OSH Act) protects you from being fired or punished for it. You have 30 days to report retaliation to OSHA.
- Near misses matter: a ladder that slid, a nail that ricocheted, a breaker that tripped while you were working. Report them so the next person doesn't get hurt.
## Your first weeks
- You'll be paired with an experienced person. Watch first, then do it while they watch.
- Ask when you're not sure. Nobody here expects you to know how to do something you've never been shown.
- Only use tools and equipment you've been trained on and signed off for in this app.''',
  videos=['complaint', 'whistle'],
  questions=[
      q('Who is protected from being fired for filing an OSHA complaint?', ['Only supervisors', 'Any worker, under Section 11(c) of the OSH Act', 'Nobody', 'Only union members'], 1, 'Retaliation is illegal.'),
      q('How long do you have to report retaliation to OSHA?', ['30 days', '1 year', '5 years', 'There is no limit'], 0, 'File within 30 days.'),
      q('Before work starts on a new job, you should know:', ['Only the homeowner\'s name', 'Power lines, shutoffs and the nearest hospital', 'Nothing until something goes wrong', 'Only where to park'], 1, 'Walk the job first.'),
      q('A nail gun nail ricochets past your face but nobody is hurt. You should:', ['Ignore it', 'Report it as a near miss', 'Hide it', 'Only tell a friend'], 1, 'Near misses prevent the next injury.'),
      q('Which tools may you use?', ['Any tool on the truck', 'Only tools you have been trained and signed off on', 'Whatever the homeowner lends you', 'Only hand tools'], 1, 'Training first.'),
  ])

x('Fall protection', '''
## Personal fall arrest, step by step
- A personal fall arrest system is three parts: anchor, body harness, and connector (lanyard or self-retracting lifeline). Body belts are not allowed for fall arrest.
- Anchors must hold 5,000 pounds per person attached, or be designed by a qualified person with a safety factor of at least two. A vent pipe, gutter or plumbing stack is not an anchor.
- Rig it so you can't free fall more than 6 feet or hit the level below. Count the lanyard length, the deceleration distance (up to 3.5 feet), your height below the D-ring, and a safety margin.
- Inspect the harness and lanyard every time: cuts, burns, frayed webbing, bent or cracked hardware, and deployed shock-absorber tags. Anything that has stopped a fall comes out of service.
- Have a rescue plan before anyone clips in. Hanging in a harness can cut off blood flow within minutes (suspension trauma). Call 911 and get the person down fast.
## Roofs and edges
- Low-slope roofs (4 in 12 or less): guardrails, nets, fall arrest, or warning lines set at least 6 feet from the edge with a safety monitor, as allowed by 1926.501(b)(10).
- Steep roofs: guardrails with toe boards, nets, or personal fall arrest.
- Holes: a hole is any gap 2 inches or more in its smallest dimension. Cover it or guard it before you walk away.
- Wall openings: if the bottom edge is less than 39 inches above the floor and the drop outside is 6 feet or more, guard it.
## Training and records
- OSHA requires fall protection training by a competent person, and a written certification of that training (1926.503). This app keeps your record.''',
  videos=['pfas', 'five_falls', 'reroofing'],
  reads=['falls_book'],
  questions=[
      q('A personal fall arrest system is made of:', ['A rope and a belt', 'Anchor, full-body harness and connector', 'A hard hat and boots', 'A ladder and a spotter'], 1, 'Body belts cannot be used for fall arrest.'),
      q('How strong must an anchor be for one person (if not designed by a qualified person)?', ['500 lb', '1,000 lb', '5,000 lb', 'Whatever the gutter holds'], 2, '1926.502(d)(15).'),
      q('Maximum free fall distance in a personal fall arrest system:', ['2 feet', '6 feet', '12 feet', 'No limit'], 1, '1926.502(d)(16).'),
      q('A harness that stopped a fall should be:', ['Washed and reused', 'Removed from service', 'Used only on low roofs', 'Given to a new hire'], 1, 'Impact-loaded gear is retired.'),
      q('Why does every job using fall arrest need a rescue plan?', ['It doesn\'t', 'Hanging in a harness can become deadly in minutes', 'For the insurance', 'Only for steel work'], 1, 'Suspension trauma.'),
      q('On a low-slope roof, warning lines must be at least how far from the edge?', ['2 feet', '6 feet', '15 feet', '25 feet'], 1, '1926.502(f).'),
  ])

x('Ladders and stairways', '''
## Choosing the ladder
- Pick the right type and duty rating: Type IA (300 lb) or IAA (375 lb) for most of our work. Your weight plus tools plus materials has to fit under the rating.
- Use fiberglass, never aluminum, anywhere near electricity: power lines, service drops, panels and fixtures.
- A stairway or ladder is required at any break in elevation of 19 inches or more (1926.1051).
## Setting up
- Extension ladders: 4-to-1 angle (1 foot out for every 4 feet up), extend 3 feet above the landing, and tie off the top or have someone hold the base.
- Stepladders: fully open with the spreaders locked. Never lean one against a wall or climb the back side. Don't stand on the top step or top cap.
- Firm, level footing. Use levelers on uneven ground, not blocks or bricks.
- Doors: lock, block or guard any door that could swing into the ladder.
## Using it
- Face the ladder and keep three points of contact. Carry tools on a belt or raise them with a line.
- Keep your belt buckle between the rails. If you have to lean, climb down and move it.
- Inspect it before each use: cracked rails, loose rungs, missing feet, bent locks. Tag a damaged ladder "Do Not Use" and take it off the job.
## Stairways
- Stairs with 4 or more risers, or more than 30 inches of rise, need a handrail and stair rail on each unprotected side.
- Don't use stair pans until they're filled, and don't use spiral stairs that aren't part of the finished building.''',
  videos=['ladder_lines'],
  questions=[
      q('Which ladder should you use near a service drop or panel?', ['Aluminum', 'Fiberglass', 'Wood with metal rungs', 'Any'], 1, 'Metal conducts electricity.'),
      q('A stairway or ladder is required at a break in elevation of:', ['6 inches', '19 inches or more', '4 feet', '6 feet'], 1, '1926.1051(a).'),
      q('Can you lean a closed stepladder against a wall and climb it?', ['Yes', 'No, use it fully open with spreaders locked', 'Only for a minute', 'Only if it is tall'], 1, '1926.1053(b)(4).'),
      q('A ladder with a cracked rail should be:', ['Taped and used', 'Tagged Do Not Use and taken out of service', 'Used carefully', 'Lent to a sub'], 1, '1926.1053(b)(16)-(17).'),
      q('Stairs need handrails when they have:', ['4 or more risers or more than 30 inches of rise', 'Any risers', '10 risers', 'Only outdoors'], 0, '1926.1052(c).'),
  ])

x('Scaffolds', '''
## Before you build or climb
- A competent person inspects the scaffold before each shift and after anything that could damage it, like a storm or a bump from equipment (1926.451(f)(3)).
- Every scaffold and part must hold its own weight plus at least 4 times the load you'll put on it.
- Base plates on mudsills or firm footing. No blocks, bricks or buckets under the legs.
- Platforms fully planked. Planks extend 6 to 12 inches past the support unless they're cleated or secured.
- Use the built-in ladder, stair tower or a properly attached ladder. Never climb the cross braces. Access is required when the platform is more than 2 feet above or below the point of access.
## Fall protection
- Guardrails or personal fall arrest are required at 10 feet or more on scaffolds (1926.451(g)).
- Top rails sit 38 to 45 inches above the platform on scaffolds built after 2000, with a midrail. Cross braces can count as a top rail or midrail only in a narrow height range; don't count on them.
- Toe boards or screens where people walk or work below.
## Rolling (baker) scaffolds
- Lock the casters before climbing. Never ride a rolling scaffold while it's moved, unless every rule in 1926.452(w) is met.
- A tall, narrow scaffold tips easily: if the height is more than 4 times the base width, it has to be guyed, tied or braced.
## Power lines and weather
- Keep the scaffold and the materials on it at least 10 feet from power lines up to 50 kV.
- No work on scaffolds in storms or high wind unless a competent person says it's safe and you're protected. Clear ice, snow and mud from planks first.''',
  videos=['scaffold_collapse', 'fixed_scaffolds'],
  questions=[
      q('Who inspects a scaffold before each shift?', ['Anyone', 'A competent person', 'The homeowner', 'No one, once is enough'], 1, '1926.451(f)(3).'),
      q('A scaffold must support its own weight plus how many times the intended load?', ['1', '2', '4', '10'], 2, '1926.451(a)(1).'),
      q('How do you get up onto a frame scaffold?', ['Climb the cross braces', 'Use the ladder, stair tower or an attached ladder', 'Jump from a truck', 'Stand on a bucket'], 1, 'Cross braces are not a ladder.'),
      q('Before climbing a rolling scaffold:', ['Lock the casters', 'Unlock the casters', 'Remove the guardrails', 'Stack blocks on top'], 0, 'Moving scaffolds tip.'),
      q('Minimum distance from power lines up to 50 kV:', ['3 feet', '10 feet', '25 feet', 'No rule'], 1, '1926.451(f)(6).'),
  ])

x('Hazard communication (chemicals and SDS)', '''
## Reading a label
- A shipping-container label has six parts: product name, signal word, hazard statements, pictograms, precautionary statements, and the maker's name and phone number.
- Signal word: "Danger" is for the more severe hazards, "Warning" for the less severe ones.
- If you pour a product into another container, label it with at least the product name and its hazards. Never use food or drink containers.
## Reading a Safety Data Sheet (SDS)
- Every SDS has the same 16 sections. The ones you'll use most:
- Section 2: hazards. Section 4: first aid. Section 5: firefighting. Section 7: handling and storage. Section 8: exposure limits and PPE.
- The office keeps an SDS for every chemical we use. Ask for it before you use something new.
## Common chemicals on our jobs
- Spray foam, adhesives, PVC primer and cement, solvents, paint strippers, thinset, grout sealers, drain cleaners, bleach and ammonia cleaners, concrete and mortar (wet cement burns skin), fuel.
- Never mix chemicals. Bleach plus ammonia, or bleach plus acids, makes toxic gas.
- Methylene chloride strippers can kill in closed rooms. Use a different product, or follow the SDS exactly with strong ventilation.''',
  questions=[
      q('Which SDS section tells you what PPE to wear?', ['Section 1', 'Section 4', 'Section 8', 'Section 16'], 2, 'Exposure controls and PPE.'),
      q('Which signal word means the more severe hazard?', ['Warning', 'Caution', 'Danger', 'Notice'], 2, 'GHS signal words.'),
      q('You pour solvent into a spray bottle. You must:', ['Do nothing', 'Label it with the product name and hazards', 'Use a water bottle', 'Hide it'], 1, 'Secondary container labels.'),
      q('Mixing bleach and ammonia:', ['Cleans better', 'Makes a toxic gas', 'Is required', 'Is safe outdoors only'], 1, 'Never mix chemicals.'),
      q('Wet concrete on your skin:', ['Is harmless', 'Can cause chemical burns: wash it off and wear gloves', 'Is good for you', 'Only matters on your face'], 1, 'Cement is caustic.'),
  ])

x('Personal protective equipment', '''
## Hard hats
- Use ANSI Z89.1 hard hats. Type I protects the top of the head; Type II also protects the sides. Class E is tested for electrical work; Class C gives no electrical protection.
- Replace the suspension when it's worn and the shell after any hard hit, cracks, or sun-faded chalky plastic. Don't drill holes or paint it.
## Eyes and face
- Safety glasses marked Z87+ for impact. Add side protection. Use goggles for dust and splashes, and a face shield over glasses for grinding, chipping and chemical pouring.
- Welding and cutting need the right shade lens for the work.
## Hearing
- If you have to raise your voice to talk to someone an arm's length away, it's loud enough to need hearing protection. Saws, grinders, chipping hammers, nail guns and compressors all qualify.
## Hands, feet and body
- Pick the glove for the job: cut-resistant, chemical-resistant (check the SDS), leather for rough material, insulated rubber only for qualified electrical work.
- Safety-toe boots with good soles. Puncture-resistant soles on demolition and framing jobs.
- High-visibility vests near traffic or moving equipment.
## Who pays
- The company pays for required PPE (1926.95(d)), with a few exceptions like ordinary safety-toe boots and everyday clothing. Damaged PPE gets replaced. Tell the office.''',
  videos=['hearing'],
  questions=[
      q('A hard hat that took a hard hit but looks fine should be:', ['Kept', 'Replaced', 'Painted', 'Drilled for air'], 1, 'Hidden damage.'),
      q('What marking shows safety glasses are impact rated?', ['Z87+', 'UV400', 'CE', 'None'], 0, 'ANSI Z87.1.'),
      q('For grinding, wear:', ['Sunglasses', 'Safety glasses plus a face shield', 'Nothing', 'Reading glasses'], 1, 'Face shields go over glasses.'),
      q('Who pays for required PPE like respirators and harnesses?', ['The worker', 'The company', 'The homeowner', 'OSHA'], 1, '1926.95(d).'),
      q('Which hard hat class is tested for electrical protection?', ['Class C', 'Class E', 'Class Z', 'None'], 1, 'Class E: electrical.'),
  ])

x('Power tools and hand tools', '''
## Guards and switches
- Never remove or tie back a guard. If a tool came with a guard, it runs with the guard.
- Hand-held circular saws, drills and grinders must have the switch the standard requires (constant-pressure, or a lock-on that releases with one motion).
## Grinders and abrasive wheels
- Check that the wheel's rated RPM is at least the grinder's RPM. A wheel spun too fast can explode.
- Ring-test a vitrified wheel before you mount it: tap it lightly. A dull thud means a crack.
- Bench grinders: work rest within 1/8 inch of the wheel and tongue guard within 1/4 inch.
- Stand to the side when you start a grinder, and let it run a minute before you use it.
## Air tools
- Clip or retain air tools so they can't blow off the hose. Hoses over 1/2 inch inside diameter need a safety valve at the source.
- Compressed air for cleaning must be under 30 psi, with chip guarding and PPE. Never blow dust off your clothes or skin.
## Cords and batteries
- Inspect cords and plugs. No missing ground pins, no taped cuts. Use GFCI protection.
- Charge lithium batteries on a hard surface, away from flammables. A swollen or hot battery comes out of service.
## Saws
- Table saw: blade guard, riving knife and push sticks. Stand to one side to stay out of kickback.
- Miter saw: hands at least 6 inches from the blade, and let the blade stop before lifting.
- Circular saw: support the work so the kerf doesn't pinch, and check the lower guard snaps back.''',
  videos=['grinder'],
  questions=[
      q('A grinder wheel must be rated for:', ['Any RPM', 'At least the grinder\'s RPM', 'Half the grinder\'s RPM', 'Only wood'], 1, 'Overspeed wheels explode.'),
      q('A bench grinder\'s work rest must be within:', ['1/8 inch of the wheel', '1 inch', '3 inches', 'Any distance'], 0, '1/8 inch keeps work from jamming.'),
      q('Compressed air for cleaning must be under:', ['30 psi with chip guarding', '90 psi', '150 psi', 'No limit'], 0, '1926.302(b)(4).'),
      q('How do you start a grinder with a new wheel?', ['Face it head on', 'Stand to the side and let it run a minute', 'Press it to the work immediately', 'Remove the guard first'], 1, 'Wheels fail at startup.'),
      q('Keep your hands how far from a miter saw blade?', ['1 inch', '6 inches or more', 'Touching the fence by the blade', 'Does not matter'], 1, 'Hands-free zone.'),
  ])

x('Electrical safety', '''
## Before you touch anything
- Company rule: panel work and new circuits go to our licensed electrician. Don't open a panel.
- For device swaps (outlets, switches, fixtures) on an existing circuit: shut off the breaker, lock or tag it, then test before you touch.
- Test live-dead-live: check your tester on a known live outlet, test the work, then check the tester on the live outlet again.
## GFCIs and cords
- On construction sites, every 120-volt, single-phase 15- and 20-amp outlet workers use must have GFCI protection, or the company must run an assured equipment grounding program (1926.404(b)(1)).
- Test GFCIs before use. Keep cords out of water and doorways, and don't run them through holes in walls or ceilings, or fasten them with staples or nails.
- Extension cords: three-wire, hard-usage or extra-hard-usage, and rated for the load.
## Overhead and buried lines
- Assume overhead lines are energized. Keep yourself, ladders and tools at least 10 feet away from lines up to 50 kV, and more for higher voltages.
- Service drops to houses count. Watch for them when you raise a ladder, gutter, or long piece of material.
- Call 811 before you dig, and dig by hand near marked lines.
## If someone is shocked
- Don't touch them while they may still be in contact. Shut off the power or use a dry non-conductive object to move the source. Call 911. Start CPR if they're not breathing.''',
  videos=['ladder_lines'],
  questions=[
      q('"Live-dead-live" means:', ['Test the tester, test the circuit, test the tester again', 'Flip the breaker three times', 'Work live, then dead', 'Call the office three times'], 0, 'Prove your tester works.'),
      q('On a construction site, 120-volt 15/20 A outlets need:', ['Nothing', 'GFCI protection or an assured grounding program', 'Duct tape', 'Two-prong plugs'], 1, '1926.404(b)(1).'),
      q('Can you hold an extension cord up with staples?', ['Yes', 'No', 'Only outdoors', 'Only with tape too'], 1, 'Damages insulation.'),
      q('A coworker is being shocked. First:', ['Grab them', 'Cut the power or move the source with something dry and non-conductive', 'Pour water', 'Wait'], 1, 'Don\'t become a second victim.'),
      q('Before digging a post hole you should:', ['Just dig', 'Call 811 and wait for marks', 'Ask a neighbor', 'Use a metal bar to probe hard'], 1, 'Buried lines kill.'),
  ])

x('Lockout/tagout (hazardous energy)', '''
## The six steps
- 1. Prepare: know every energy source (electric, gas, water pressure, springs, gravity, stored air).
- 2. Notify the people affected: homeowner, tenants, other trades.
- 3. Shut the equipment down the normal way.
- 4. Isolate: breaker off, valve closed, plug pulled.
- 5. Lock and tag: your own lock and tag, with your name. One lock per person working.
- 6. Verify: try to start it, test for voltage, open a drain to show pressure is gone. Only then start work.
## Stored energy
- Bleed air tanks and hoses, block raised parts, discharge capacitors (HVAC equipment holds a charge), drain hot water and let it cool.
## Removing locks
- Only the person who put a lock on takes it off. If they've left, the office follows a written procedure to remove it.
- Before restoring power: tools out, guards back on, everybody clear.
## Examples on our jobs
- Water heater: power or gas off, cold supply closed, tank drained, T&P checked.
- Garage door opener or spring: unplug, lower the door, and leave spring work to a trained person.
- Disposal or dishwasher: breaker off and locked, tested dead.''',
  videos=['loto', 'panel'],
  questions=[
      q('Who may remove your lock?', ['Anyone', 'Only you (or the office by written procedure)', 'The homeowner', 'The next shift'], 1, 'Your lock, your life.'),
      q('After locking out a disposal you should:', ['Start work', 'Verify it is dead: try the switch and test for voltage', 'Remove the lock', 'Call the electrician'], 1, 'Verify before work.'),
      q('Stored energy includes:', ['Only electricity', 'Springs, air pressure, hot water, capacitors and raised parts', 'Nothing once unplugged', 'Only gas'], 1, 'Release or block it.'),
      q('How many locks when three people work on the same equipment?', ['One', 'Three: one per person', 'None', 'Two'], 1, 'Each person controls their own safety.'),
      q('Before restoring power you must:', ['Make sure tools are out and everyone is clear', 'Just flip it on', 'Leave the lock on', 'Ask the homeowner to do it'], 0, 'Check before you energize.'),
  ])

x('Silica and dust', '''
## Why it matters
- Crystalline silica is in concrete, brick, block, stone, mortar, tile, grout, and engineered quartz countertops. Cutting, grinding, drilling and chipping it makes dust fine enough to scar your lungs for life (silicosis), and it causes lung cancer and kidney disease.
- OSHA's limit is 50 micrograms per cubic meter over 8 hours. That's a tiny amount you can't see.
## Table 1: the easy way to comply
- OSHA's Table 1 (1926.1153) lists tasks and the controls that work for each, like water on the blade or a shroud with a vacuum, and when a respirator is also needed.
- Follow Table 1 exactly: the right water flow, a vacuum with the right airflow and a HEPA or high-efficiency filter, and a filter-cleaning setting.
## Housekeeping
- No dry sweeping or brushing silica dust, and no compressed air to clean it, if wet methods or a HEPA vacuum would work.
## Our plan
- The company keeps a written exposure control plan and names a competent person for each job.
- If you have to wear a respirator for silica 30 or more days a year, you get a medical exam paid for by the company, every 3 years.''',
  videos=['silica_drill'],
  questions=[
      q('Which materials contain silica?', ['Concrete, brick, stone, tile and quartz countertops', 'Only sand at the beach', 'Drywall paper', 'Wood'], 0, 'Most masonry and stone.'),
      q('OSHA\'s silica limit over 8 hours is:', ['50 micrograms per cubic meter', '5 grams', 'Visible dust only', 'There is none'], 0, '1926.1153.'),
      q('Can you use compressed air to clean silica dust off a floor?', ['Yes', 'Not when wet methods or a HEPA vacuum would work', 'Only in the morning', 'Always'], 1, 'Housekeeping rules.'),
      q('What is Table 1?', ['A list of tasks and the dust controls that work for each', 'A lunch table', 'A tax form', 'A ladder chart'], 0, 'Follow it exactly.'),
      q('Workers who wear a respirator for silica 30+ days a year get:', ['A bonus', 'A medical exam paid by the company', 'Nothing', 'A day off'], 1, 'Medical surveillance.'),
  ])

x('Lead-safe work practices (EPA RRP)', '''
## When the RRP rule applies
- Paid work that disturbs paint in a home or child-occupied building built before 1978: more than 6 square feet inside, more than 20 square feet outside, or any window replacement or demolition.
- The company must be an EPA-certified firm, and a certified renovator must direct the work. Homeowners get the "Renovate Right" pamphlet before work starts.
## Setting up
- Post warning signs. Cover floors with plastic and close and cover vents inside. Outside, cover the ground 10 feet beyond the work, or more.
- Keep everyone else out of the work area, especially children and pregnant women.
## Prohibited practices
- No open-flame burning or torching of paint.
- No power sanding, grinding, planing or blasting unless the tool has a HEPA vacuum shroud.
- No heat guns at 1100 degrees F or more.
## Clean up and verification
- Mist and fold plastic dirty side in. HEPA vacuum, then wet wipe. The certified renovator does cleaning verification with the EPA cleaning verification card.
- Don't take lead dust home: change clothes and wash before you leave the job.
## OSHA lead rules for you
- OSHA's lead standard (1926.62) protects workers: the limit is 50 micrograms per cubic meter. Some tasks, like scraping, sanding, torch work and demolition, need protection until air monitoring shows otherwise.''',
  questions=[
      q('RRP applies to homes built before:', ['1950', '1978', '1990', '2000'], 1, 'Lead paint ban year.'),
      q('Inside, RRP rules apply when disturbing more than:', ['1 square foot', '6 square feet', '100 square feet', 'Any amount'], 1, '6 sq ft interior, 20 sq ft exterior.'),
      q('Which is prohibited on lead paint?', ['HEPA vacuuming', 'Open-flame burning', 'Wet scraping', 'Misting'], 1, 'Torching makes lead fumes.'),
      q('Heat guns on lead paint must stay below:', ['500 F', '1100 F', '2000 F', 'No limit'], 1, 'RRP rule.'),
      q('To avoid taking lead home:', ['Wear work clothes home', 'Change clothes and wash before you leave', 'Shake out your clothes in the car', 'Nothing'], 1, 'Protect your family.'),
  ])

x('Asbestos awareness', '''
## Where it hides in houses and older buildings
- Popcorn ceilings, 9-by-9 floor tiles and black mastic, some sheet vinyl, old joint compound and textured walls, pipe and boiler insulation, vermiculite attic insulation, cement siding and roofing, old duct tape and duct wrap.
- OSHA says to presume that thermal system insulation and surfacing materials in buildings built before 1981 contain asbestos unless they've been tested.
## What you do
- Awareness training means you know where it might be and you don't disturb it. Removal or repair of asbestos material takes specific OSHA training (Class I to IV) and often state licensing.
- If you find something suspicious, stop, keep people out, and call the office. A sample can be sent to a lab.
- Never sand, drill, scrape, cut or break suspect material. Never dry sweep or vacuum it with a regular shop vac.
## Why it matters
- Fibers can cause asbestosis, lung cancer and mesothelioma, often 20 to 40 years later. There's no safe way to un-breathe them.
- OSHA's limit is 0.1 fiber per cubic centimeter over 8 hours.''',
  questions=[
      q('Which of these might contain asbestos?', ['Vermiculite attic insulation', 'New fiberglass batts', 'Pine boards', 'PEX tubing'], 0, 'Common in older homes.'),
      q('Pipe insulation in a 1970 building should be:', ['Presumed to contain asbestos until tested', 'Assumed safe', 'Sanded smooth', 'Removed by anyone'], 0, 'Presumed asbestos-containing material.'),
      q('Can you vacuum suspect asbestos dust with a regular shop vac?', ['Yes', 'No', 'Only with a new bag', 'Only outside'], 1, 'Spreads the fibers.'),
      q('Asbestos diseases usually show up:', ['The next day', '20 to 40 years later', 'Never', 'Within a week'], 1, 'Long delay.'),
      q('Awareness training lets you:', ['Remove asbestos', 'Recognize it and avoid disturbing it', 'Sign off clearance tests', 'Train others to remove it'], 1, 'Removal needs more training.'),
  ])

x('Respiratory protection', '''
## The right respirator
- Dust masks (filtering facepieces like N95s) filter particles only. They do nothing for vapors, gases or low oxygen.
- Half-face respirators with cartridges: P100 for dust and lead, organic vapor for solvents, or combination cartridges. Match the cartridge to the hazard on the SDS.
- "N" filters are not for oily mists. Use "R" or "P" filters around oil.
## Before you wear one (required use)
- Medical evaluation first, then a fit test before first use and every year after, for the exact make, model and size you'll wear (1910.134).
- Clean-shaven where the seal touches your face. Beards and stubble break the seal.
- Do a user seal check every time you put it on: cover and breathe in (it should pull in), cover and breathe out (it should push out slightly).
## Care
- Change cartridges on schedule or when you smell or taste the chemical. Change particle filters when breathing gets hard.
- Clean and store reusable respirators in a clean bag, out of the sun and dust.
## Voluntary use
- If you choose to wear a dust mask when it isn't required, you still get OSHA's Appendix D information sheet. Ask the office.''',
  videos=['resp_types', 'resp_medical', 'resp_care'],
  questions=[
      q('An N95 protects against:', ['Particles like dust', 'Solvent vapors', 'Low oxygen', 'Carbon monoxide'], 0, 'Particles only.'),
      q('Required respirator use needs:', ['Nothing', 'A medical evaluation and a fit test', 'Only a receipt', 'A note from a friend'], 1, '1910.134.'),
      q('How often is a fit test repeated?', ['Every year', 'Every 10 years', 'Never', 'Each day'], 0, 'Annual fit testing.'),
      q('Which filter for oily mist?', ['N', 'R or P', 'Any', 'None'], 1, 'N is not oil resistant.'),
      q('You can smell paint thinner through your organic vapor cartridge. You should:', ['Keep working', 'Leave the area and change cartridges', 'Breathe less', 'Tape it'], 1, 'Breakthrough.'),
  ])

x('Heat and cold stress', '''
## Heat: who is at risk
- New workers and people coming back from a week or more off are at the highest risk. Most heat deaths happen in the first few days on the job.
- Build up slowly: about 20% of a normal day's heat exposure on day one, adding 20% a day.
- Attics, roofs, crawlspaces and inside closed houses with no AC can be much hotter than the forecast.
## Water, rest, shade
- Drink about a cup of water every 15 to 20 minutes, even if you're not thirsty. Avoid energy drinks and alcohol.
- Take breaks in the shade or AC. Work the heaviest tasks early.
## Know the signs
- Heat exhaustion: heavy sweating, cramps, headache, nausea, dizziness. Move to a cool place, loosen clothing, sip water, and tell your supervisor.
- Heat stroke: confusion, slurred speech, passing out, hot skin, seizures. This is a medical emergency. Call 911 and cool the person right away with cold water or ice.
## Cold
- Hypothermia: shivering, confusion, slurred speech. Frostbite: numb, white or gray skin. Get warm and get help.
- Layer up, keep dry, and take warm breaks. Wet clothing pulls heat out fast.''',
  videos=['heat'],
  questions=[
      q('Who is at highest risk of heat illness?', ['Workers with years in the heat', 'New workers in their first days', 'Office staff', 'Nobody'], 1, 'Acclimatize.'),
      q('Water in the heat:', ['Only at lunch', 'About a cup every 15 to 20 minutes', 'Only when thirsty', 'Energy drinks instead'], 1, 'Stay ahead of thirst.'),
      q('Confusion and hot skin in the heat means:', ['Take a nap', 'Heat stroke: call 911 and cool them now', 'Drink coffee', 'Keep working'], 1, 'Emergency.'),
      q('Attics in summer are:', ['Cooler than outside', 'Often much hotter than the forecast', 'The same', 'Not a concern'], 1, 'Plan short trips.'),
      q('Frostbite looks like:', ['Red, sweaty skin', 'Numb, white or gray skin', 'A rash', 'Nothing'], 1, 'Get warm.'),
  ])

x('Fire prevention and hot work', '''
## Fire extinguishers
- On construction sites: an extinguisher rated at least 2A for every 3,000 square feet, with no more than 100 feet of travel to reach one (1926.150).
- Within 50 feet of more than 5 gallons of flammable liquids or 5 pounds of flammable gas, have one rated at least 10B.
- PASS: Pull the pin, Aim at the base, Squeeze, Sweep. Fight only small fires with a clear exit behind you.
## Flammable liquids
- Store gasoline in approved safety cans, never in house containers. Fuel tools outside, with the engine off and cool.
- Oily or stain-soaked rags can catch fire on their own. Lay them flat outside to dry or put them in a metal can with a lid, and get them off the job.
## Hot work: soldering, brazing, welding, cutting, grinding
- Move combustibles away (35 feet is the common rule) or cover them with fire-resistant blankets. Watch for hidden combustibles behind walls and under floors.
- Keep an extinguisher in reach, and keep a fire watch during the work and for at least 30 minutes after (NFPA 51B). Check again later.
- Don't use torches on old paint or in walls with wood framing when another method works.''',
  videos=['co'],
  questions=[
      q('How far may you have to walk to an extinguisher on a site?', ['No more than 100 feet', '500 feet', 'To the truck', 'No rule'], 0, '1926.150(c)(1)(i).'),
      q('PASS stands for:', ['Pull, Aim, Squeeze, Sweep', 'Push, Aim, Spray, Stop', 'Pull, Ask, Spray, Smile', 'None'], 0, 'Extinguisher use.'),
      q('Stain-soaked rags should be:', ['Wadded in a pile', 'Laid flat outside or in a lidded metal can', 'Left in the trash bag', 'Put in the truck'], 1, 'Spontaneous combustion.'),
      q('After soldering in a wall, keep a fire watch for at least:', ['30 minutes', '30 seconds', '5 minutes', 'Not needed'], 0, 'Smoldering fires.'),
      q('Gasoline belongs in:', ['A water jug', 'An approved safety can', 'A bucket', 'A coffee can'], 1, '1926.152.'),
  ])

x('Struck-by and caught-between hazards', '''
## Struck-by
- Vehicles and equipment: wear high-visibility clothing, stay out of blind spots, and make eye contact with the operator before you walk near a machine.
- Backing: equipment with an obstructed rear view needs a working backup alarm or a spotter (1926.601 and 1926.602).
- Falling objects: secure tools and materials at height, use toe boards and debris nets, and barricade below. Never walk under a suspended load.
- Flying objects: nail guns, saws, grinders, powder-actuated tools and compressed air. Eye and face protection.
## Caught-in or between
- Unprotected trenches are the biggest caught-in killer.
- Never work between a moving machine and a fixed object, like a wall, truck or stack of material.
- Keep guards on belts, pulleys and gears. Lock out machines before clearing a jam.
- Loose clothing, gloves, jewelry and long hair can be pulled into rotating tools like drills and mixers.
- Swing radius: stay out of the swing of excavators and cranes. Barricade it.''',
  videos=['swing_crane', 'backover'],
  questions=[
      q('Before walking near a running machine:', ['Make eye contact with the operator', 'Wave and keep going', 'Run past quickly', 'Nothing'], 0, 'Be seen.'),
      q('Equipment with a blocked rear view needs:', ['A loud radio', 'A backup alarm or a spotter', 'Nothing', 'A bumper sticker'], 1, '1926.601/602.'),
      q('The excavator swing area should be:', ['A shortcut', 'Barricaded and kept clear', 'Used for breaks', 'Ignored'], 1, 'Crush zone.'),
      q('Long hair near a drill press or mixer:', ['Is fine', 'Should be tied back', 'Should be loose', 'Does not matter'], 1, 'Entanglement.'),
      q('Clearing a jam on a machine:', ['Reach in while it runs', 'Lock it out first', 'Use your foot', 'Ask the homeowner'], 1, 'Lockout.'),
  ])

x('Excavation and trenching', '''
## The numbers
- 5 feet deep or more: a protective system is required (sloping, benching, shoring or a trench box), unless it's entirely in stable rock. Under 5 feet, a competent person decides.
- 20 feet deep or more: the protective system must be designed by a registered professional engineer.
- 4 feet deep or more: a ladder, stairway or ramp within 25 feet of travel for every worker.
- Spoil piles and equipment at least 2 feet back from the edge.
## Soil
- Type A is the most stable, Type C the least. Previously dug soil, sandy soil, and soil with water seeping in is Type C.
- Maximum slopes: Type A 3/4 to 1, Type B 1 to 1, Type C 1-1/2 to 1 (about 34 degrees).
## Every day
- A competent person inspects the trench before each shift, after rain, and whenever conditions change.
- Test the air in trenches deeper than 4 feet where low oxygen or gas could build up, such as near sewers, landfills or gas lines.
- Call 811 before digging. Keep water out of the trench. Never work under raised loads or buckets.
## If a trench collapses
- Don't jump in. A second collapse often follows. Call 911.''',
  videos=['trenching', 'soil'],
  questions=[
      q('A protective system is required at what depth?', ['2 feet', '5 feet or more', '10 feet', '20 feet'], 1, '1926.652(a).'),
      q('Spoil piles must be at least how far from the edge?', ['6 inches', '2 feet', '10 feet', 'No rule'], 1, '1926.651(j)(2).'),
      q('A trench 20 feet deep needs a protective system designed by:', ['A laborer', 'A registered professional engineer', 'The homeowner', 'Anyone'], 1, '1926.652.'),
      q('Which soil type is least stable?', ['Type A', 'Type B', 'Type C', 'Stable rock'], 2, 'Type C.'),
      q('A trench collapses on a coworker. You:', ['Jump in and dig', 'Call 911 and stay out', 'Leave', 'Use the excavator to dig fast'], 1, 'Secondary collapse.'),
  ])

x('Confined spaces', '''
## What counts
- A confined space is big enough to get into, has limited ways in or out, and isn't meant for people to stay in. On our jobs that can be crawlspaces, attics, tanks, pits, sewer manholes, vaults and large ducts.
- It becomes "permit-required" if it has, or could have, a dangerous atmosphere, could engulf you, has a shape that could trap you, or has any other serious hazard.
## Before entry (permit spaces)
- The company evaluates the space and writes a permit. Roles: entry supervisor, attendant who stays outside, and entrant.
- Test the air in this order: oxygen (19.5% to 23.5%), flammable gases (under 10% of the LEL), then toxics like carbon monoxide and hydrogen sulfide.
- Ventilate with fresh air, and keep testing while people are inside.
## Rescue
- Most confined-space deaths are would-be rescuers. Never go in after someone unless you're a trained rescuer with the right equipment.
- Call 911 and use non-entry rescue (a retrieval line) when it's set up.
## On our jobs
- Gas-powered tools, generators and heaters in a crawlspace or basement can fill it with carbon monoxide. Use electric tools.
- Spray foam, solvents and paint in small spaces make flammable and toxic air. Ventilate and test.''',
  videos=['cs_vent_fire', 'cs_paint_fire'],
  reads=['confined_res'],
  questions=[
      q('Safe oxygen range for entry:', ['10% to 15%', '19.5% to 23.5%', '25% to 30%', 'Any amount'], 1, 'Below or above is dangerous.'),
      q('Test the air in what order?', ['Oxygen, flammables, toxics', 'Toxics, oxygen, flammables', 'Any order', 'No testing needed'], 0, 'Oxygen first.'),
      q('Who stays outside during a permit entry?', ['Nobody', 'The attendant', 'The homeowner', 'The entrant'], 1, 'Attendant monitors.'),
      q('Most confined space deaths are:', ['From falls', 'Would-be rescuers', 'From noise', 'From heat'], 1, 'Don\'t go in after them.'),
      q('Painting in a small closed tank can cause:', ['Nothing', 'A flammable and toxic atmosphere', 'Better paint', 'Cold'], 1, 'Ventilate and test.'),
  ])

x('Material handling and back safety', '''
## Lift smart
- Plan the lift: how heavy, how far, where it's going, what's in the way.
- Get close, bend your knees, keep your back straight, and lift with your legs. Don't twist; turn your feet.
- Use a dolly, appliance cart, drywall lift or a second person. Water heaters, appliances, cabinets, doors and sheet goods are two-person lifts.
## Storing materials
- Stack materials so they can't fall, slide or collapse. Remove nails from used lumber before stacking.
- Keep stored material at least 6 feet from floor openings and 10 feet from exterior wall edges that don't extend above the material.
- Block round items like pipe, rolls of flooring and tanks so they can't roll.
## Repetitive work
- Rotate tasks, use knee pads, keep your wrists straight, and take short stretch breaks. Report aches early, before they become injuries.''',
  videos=['stone', 'cables', 'ergo'],
  questions=[
      q('When you lift, avoid:', ['Bending knees', 'Twisting your back', 'Getting close to the load', 'Asking for help'], 1, 'Turn your feet instead.'),
      q('A 50-gallon water heater is:', ['A one-person carry', 'A two-person lift or a cart', 'Easy to throw', 'Carried on your head'], 1, 'Use help.'),
      q('Stored material near a floor opening must be at least:', ['1 foot away', '6 feet away', 'On the edge', 'No rule'], 1, '1926.250(b)(1).'),
      q('Used lumber should have nails removed:', ['Before stacking', 'Never', 'After it falls', 'Only on Fridays'], 0, '1926.250(b)(8).'),
      q('When should you report sore wrists or back?', ['Early, before it becomes an injury', 'Never', 'Only if you miss work', 'After a year'], 0, 'Early reporting.'),
  ])

x('First aid, CPR and bloodborne pathogens', '''
## Be ready
- Every crew needs a person trained in first aid and CPR when a clinic or hospital isn't close by (1926.50). Know where the first aid kit is.
- First aid kits stay in weatherproof containers and get checked before each job and at least weekly.
- Where people could be splashed by corrosive chemicals, eyewash must be available right away.
## Common injuries
- Cuts: pressure with a clean cloth, raise the limb. Deep cuts and cuts from dirty or rusty material need medical care.
- Eye injuries: flush with clean water for at least 15 minutes. Don't rub. Don't remove anything stuck in the eye.
- Burns: cool running water for 10 to 20 minutes. No ice, no butter.
- Falls with head, neck or back pain: don't move them. Call 911.
## Bloodborne pathogens
- Treat all blood as infectious. Wear gloves when helping someone who's bleeding.
- Clean blood with a bleach solution, and bag bloody material. Report any blood exposure to your skin, eyes or mouth the same day.''',
  questions=[
      q('Flush an eye with chemical in it for at least:', ['15 minutes', '15 seconds', '1 minute', 'Not needed'], 0, 'Flush long.'),
      q('For a burn, use:', ['Ice', 'Cool running water for 10 to 20 minutes', 'Butter', 'Nothing'], 1, 'Cool water.'),
      q('Someone fell and has neck pain. You:', ['Sit them up', 'Don\'t move them, call 911', 'Walk them to the truck', 'Give them water and leave'], 1, 'Spine injury.'),
      q('How often should first aid kits be checked?', ['Before each job and at least weekly', 'Once a year', 'Never', 'When empty'], 0, '1926.50(d)(2).'),
      q('Blood on a coworker\'s tool: treat it as', ['Harmless', 'Potentially infectious: gloves and bleach clean-up', 'Paint', 'Dirt'], 1, 'Universal precautions.'),
  ])

x('Driving and vehicle safety', '''
## Before you drive
- Walk around the truck: tires, lights, mirrors, load, trailer hitch and chains. Report problems before you drive it.
- Everyone wears a seat belt, every trip.
## Loads and trailers
- Secure every load with straps rated for the weight. Ladders and long material need a red flag on the overhang.
- Don't exceed the truck's or the trailer's weight rating. Check trailer lights and brakes.
## On the road
- No phones while driving: no texting, no calls in your hand. Pull over.
- Plan routes, leave on time, and don't drive tired.
## On the job site
- Back in when you can. Use a spotter when the view is blocked.
- Park out of the way of other trades and equipment, with the brake set and the wheels chocked on hills.''',
  questions=[
      q('Ladders hanging past the tailgate need:', ['Nothing', 'Securing and a red flag', 'A bungee only', 'A sticker'], 1, 'Visible overhang.'),
      q('A text comes in while you drive. You:', ['Read it', 'Pull over first', 'Reply quickly', 'Hold the phone low'], 1, 'Distracted driving.'),
      q('Backing out of a tight driveway with a blocked view:', ['Go fast', 'Use a spotter', 'Honk and go', 'Close your eyes'], 1, 'Spotter.'),
      q('Before driving the company truck:', ['Walk around and check it', 'Just drive', 'Check only the radio', 'Wait for someone else'], 0, 'Pre-trip check.'),
      q('Seat belts are required:', ['Only on highways', 'Every trip, for everyone', 'Only for the driver', 'Never in town'], 1, 'Always.'),
  ])

x('Aerial lifts (boom lifts)', '''
## Before you use it
- Only trained and authorized people operate aerial lifts. Read the manual and the decals for the specific machine.
- Test the lift controls every day before use (1926.453(b)(2)(i)): ground controls, platform controls, emergency stop, and emergency lowering.
- Walk the area: holes, drop-offs, soft ground, slopes, overhead lines and obstructions.
## While working
- Stand firmly on the platform floor. Never sit or climb on the edge or rails, and never use planks, ladders or boxes to get higher.
- Wear a full-body harness with the lanyard attached to the anchor in the basket. Never tie off to a nearby pole, beam or structure.
- Don't exceed the platform capacity, and don't drive with the platform raised unless the manufacturer allows it.
- Keep at least 10 feet from power lines up to 50 kV. Have a spotter watching the clearance.
- Watch for crushing hazards: getting pinned between the basket and a beam, soffit or ceiling is a common way to die in a boom lift.
- Stop work when the wind is above the manufacturer's limit.''',
  questions=[
      q('Lift controls must be tested:', ['Every day before use', 'Once a month', 'Only after a crash', 'Never'], 0, '1926.453(b)(2)(i).'),
      q('In a boom lift, attach your lanyard to:', ['A nearby beam', 'The anchor point in the basket', 'A power pole', 'Nothing'], 1, '1926.453(b)(2)(v).'),
      q('To reach higher in a boom lift you may:', ['Stand on the rail', 'Put a ladder in the basket', 'Reposition the lift', 'Stand on a bucket'], 2, 'Feet on the floor.'),
      q('A common deadly boom lift hazard:', ['Getting crushed between the basket and overhead structure', 'Sunburn', 'Noise', 'Paint'], 0, 'Watch overhead.'),
  ])

x('Scissor lifts', '''
## Inspect and test
- Before each shift: guardrails and gate, controls, emergency stop and lowering, tires, pothole guards, leaks, and the battery or fuel.
- Read the manual and the capacity plate. Know the wind rating; many scissor lifts are indoor-only.
## Working safely
- Fall protection on scissor lifts is the guardrail system. Keep the gate or chain closed, and never stand on or climb the rails.
- Drive elevated only on firm, level ground, slowly, and only if the manufacturer allows it. Look for holes, drop-offs, debris and floor openings.
- Watch overhead for beams, joists and ductwork. People are crushed between the platform and the ceiling.
- Don't overload it. Keep materials inside the rails.
- Keep 10 feet from power lines.''',
  questions=[
      q('Fall protection on a scissor lift is mainly:', ['The guardrail system', 'A hard hat', 'Nothing', 'A ladder'], 0, 'Keep the gate closed.'),
      q('Driving a scissor lift elevated is allowed:', ['Anywhere', 'Only on firm, level ground when the maker allows it', 'Down ramps', 'Over curbs'], 1, 'Tip-over risk.'),
      q('Before each shift you should:', ['Inspect it and test the controls', 'Skip checks', 'Only check the horn', 'Ask a friend'], 0, 'Pre-use inspection.'),
      q('Indoor-only scissor lifts outdoors in wind:', ['Fine', 'Not allowed', 'Only at night', 'Only lowered'], 1, 'Follow the wind rating.'),
  ])

x('Forklifts and telehandlers', '''
## Training and evaluation
- You need formal training, hands-on practice, and an evaluation of your driving on the machine type you'll use. The evaluation is repeated at least every 3 years, and after any accident, near miss, or unsafe driving (1910.178(l)).
## Pre-shift check
- Check forks, chains, mast, tires, brakes, steering, horn, lights, seat belt, fluid leaks and the data plate before every shift.
## Driving
- Wear the seat belt. Travel with the load low and tilted back. Drive in reverse when the load blocks your view.
- Never let anyone ride on the forks or stand under raised forks.
- Telehandlers: use the load chart for the boom angle and extension. A load that's safe close in can tip you over at full extension.
## If it tips
- Stay in the seat. Hold on, brace your feet, and lean away from the fall. Don't jump.''',
  questions=[
      q('Forklift driving evaluation is repeated at least every:', ['3 years', '10 years', 'Month', 'Never'], 0, '1910.178(l)(4)(iii).'),
      q('If a forklift starts to tip, you should:', ['Jump clear', 'Stay in the seat, hold on and lean away', 'Climb out the back', 'Steer harder'], 1, 'Most deaths are from jumping.'),
      q('A telehandler load chart tells you:', ['Fuel use', 'How much you can lift at each boom angle and reach', 'Tire pressure', 'Nothing'], 1, 'Capacity changes with reach.'),
      q('Riding on the forks is:', ['Allowed for short trips', 'Never allowed', 'OK with a helmet', 'OK on flat ground'], 1, 'No riders.'),
  ])

x('Heavy equipment (skid steers, mini excavators, backhoes)', '''
## Every day
- Walk around: tires or tracks, hydraulics, attachments locked, lights, backup alarm, seat belt, and the seat bar or lift arm safety device.
- Mount and dismount with three points of contact. Never jump off.
## Operating
- Wear the seat belt. Rollover protection (ROPS) only helps if you stay inside it.
- Skid steers: never bypass the seat bar or the interlocks. Never get under raised lift arms unless the lift arm support device is in place.
- Keep the bucket low when traveling. Travel straight up and down slopes, with the heavy end uphill.
- Mini excavators: barricade the swing radius. Never swing a load over people.
- Call 811 before digging. Dig by hand near marked utilities.
## Parking
- Lower the bucket or attachment to the ground, set the brake, shut it off, and take the key.''',
  videos=['swing_crane'],
  questions=[
      q('On a skid steer, you may get under raised arms when:', ['The engine is off', 'The lift arm support device is in place', 'Someone holds the controls', 'Never, even with support'], 1, 'Lift arm support device.'),
      q('ROPS protects you only if:', ['You wear the seat belt', 'You jump clear', 'The door is open', 'It is painted'], 0, 'Stay in the seat.'),
      q('When parking a skid steer:', ['Leave the bucket raised', 'Lower the bucket, set the brake, shut it off', 'Leave it running', 'Leave the key in'], 1, 'Safe park.'),
      q('Traveling with a loaded bucket on a slope:', ['Heavy end uphill, bucket low', 'Bucket high', 'Sideways', 'Fast'], 0, 'Stability.'),
  ])

x('Electrical trade work', '''
## What we do and don't do
- Company rule: panel work, service changes and new circuits go to our licensed electrician. Check state licensing rules before any electrical work.
## Safe device work
- Identify the circuit, turn the breaker off, lock or tag it, and test live-dead-live. Remember some boxes are fed by two circuits (multi-wire branch circuits and three-way switches).
- Never trust the switch or the breaker label alone.
- Aluminum branch wiring in older homes needs special connectors. Call the office if you find it.
## Arc flash
- Arc flash can happen when a tool or wire slips in a live panel. Only qualified people with the right PPE work on or near energized parts (NFPA 70E).
## Overhead and crawl spaces
- Look for damaged wiring, open splices and rodent-chewed cables in attics and crawlspaces. Don't touch, report it.''',
  videos=['cables'],
  questions=[
      q('Who handles panel work and new circuits?', ['Any employee', 'Our licensed electrician', 'The homeowner', 'Nobody'], 1, 'Company rule.'),
      q('A box can still be live after one breaker is off because:', ['It can be fed by more than one circuit', 'It can\'t', 'Breakers never work', 'Of the weather'], 0, 'Test every wire.'),
      q('Arc flash happens when:', ['A tool or wire faults in live equipment', 'You use a flashlight', 'It is sunny', 'Never'], 0, 'Energized work is for qualified people.'),
      q('You find aluminum branch wiring:', ['Use normal wire nuts', 'Call the office: it needs special connectors', 'Ignore it', 'Tape it'], 1, 'Fire risk.'),
      q('Should you trust a breaker label?', ['Always', 'No, test before touching', 'Only if typed', 'Only new panels'], 1, 'Labels are often wrong.'),
  ])

x('Plumbing', '''
## Water heaters (we install these ourselves)
- Gas: shut the gas valve, check for leaks with soap solution (never a flame), and make sure the vent pitches up, is sealed and has proper clearance. Bad venting means carbon monoxide.
- Electric: lock out the breaker and test dead before touching wires.
- Install the T&P relief valve and its discharge pipe to code. Never cap or plug it.
- Use a cart or two people. A full tank can weigh 400+ pounds; drain before moving.
## Torches and solder
- Hot work rules: clear combustibles, use a heat shield, keep an extinguisher close, and fire watch for 30 minutes after.
- Use lead-free solder on drinking water lines.
## Sewer and drains
- Sewer gas contains hydrogen sulfide and methane. Ventilate, and never enter a manhole or pit without confined space procedures.
- Drain cleaners are corrosive. Goggles, gloves, and never mix products. Warn the next person if you used one.
- Wear gloves when handling sewage, and wash before eating.''',
  videos=['co'],
  questions=[
      q('Check gas connections for leaks with:', ['A lighter', 'Soap solution or a gas detector', 'Your nose only', 'Nothing'], 1, 'Never a flame.'),
      q('The T&P relief valve on a water heater:', ['Can be capped', 'Must never be plugged and needs a proper discharge pipe', 'Is optional', 'Faces the homeowner'], 1, 'Prevents tank explosions.'),
      q('Poor water heater venting can cause:', ['Carbon monoxide poisoning', 'Better heat', 'Lower bills', 'Nothing'], 0, 'CO kills.'),
      q('Solder on drinking water lines must be:', ['Lead-free', 'Any kind', '50/50 lead', 'Silver only'], 0, 'Safe water.'),
      q('Someone used drain cleaner before you arrived. You:', ['Plunge hard', 'Ask what was used, wear goggles and gloves', 'Mix in another cleaner', 'Use your hands'], 1, 'Chemical burns.'),
  ])

x('Welding, cutting and brazing', '''
## Gas cylinders
- Store and use cylinders upright and secured (chained or in a cart). Valve caps on when not in use.
- Store oxygen at least 20 feet from fuel gas, or behind a 5-foot noncombustible barrier rated for half an hour.
- Use flashback arrestors and check valves. Never use acetylene above 15 psi. Leak-test with soap solution.
- Never use oxygen to blow off clothes or dust; oil plus oxygen can explode.
## Arc welding
- Inspect cables and holders. Keep yourself dry and insulated. Ground the work properly.
- Protect people nearby with screens from the arc flash.
## Fumes
- Galvanized steel, coatings and stainless make toxic fumes. Use ventilation or local exhaust, and a respirator when required.
## Fire
- Hot work permit when the job calls for one. Fire watch during work and 30 minutes after.''',
  videos=['welder_shock'],
  questions=[
      q('Oxygen and fuel gas cylinders in storage must be:', ['Together', '20 feet apart or separated by a fire-rated barrier', 'Lying down', 'In the truck cab'], 1, '1926.350(a)(10).'),
      q('Acetylene must not be used above:', ['15 psi', '50 psi', '100 psi', 'No limit'], 0, 'Unstable above 15 psi.'),
      q('Welding galvanized steel:', ['Is harmless', 'Makes toxic zinc fumes: ventilate', 'Needs no PPE', 'Smells good'], 1, 'Metal fume fever.'),
      q('Can oxygen be used to blow dust off clothes?', ['Yes', 'No, it can cause a fire', 'Only at low pressure', 'Only outdoors'], 1, 'Oxygen-enriched fabric burns fast.'),
      q('Cylinders should be stored:', ['Upright, secured, caps on', 'On their side', 'Loose in the truck', 'Near heaters'], 0, 'Secured.'),
  ])

x('Painting and coatings', '''
## Prep
- Pre-1978 homes: follow lead-safe RRP rules before sanding or scraping.
- Protect floors and furnishings, and post signs so nobody walks into wet coatings.
## Spraying
- Airless sprayers inject paint into skin at high pressure. A tiny wound can lose a finger. Never point the gun at anyone, lock the trigger, and relieve pressure before cleaning the tip. Get to a hospital right away for any injection injury.
- Ventilate when spraying, and use a respirator matched to the coating's SDS.
## Solvents and fire
- Oil-based paints and thinners are flammable. No smoking, pilot lights or sparks nearby.
- Oily rags: lay flat outside or in a metal can with a lid.
## Heights
- Ladder and scaffold rules apply. Don't overreach to cut in; move the ladder.''',
  videos=['cs_paint_fire'],
  questions=[
      q('An airless sprayer injection injury is:', ['A small cut', 'A medical emergency: go to a hospital now', 'Fine to bandage', 'Rare and harmless'], 1, 'Can cause amputation.'),
      q('Before cleaning a sprayer tip:', ['Relieve the pressure and lock the trigger', 'Keep it pressurized', 'Use your finger', 'Point it at your hand'], 0, 'Injection hazard.'),
      q('Pilot lights near oil-based paint fumes:', ['Are fine', 'Can ignite the vapors', 'Help dry paint', 'Don\'t matter'], 1, 'Fire.'),
      q('Painting in a small closed room needs:', ['Nothing', 'Ventilation and the right respirator', 'More paint', 'A fan blowing in only'], 1, 'Vapors build up.'),
      q('Cutting in high on a ladder, you should:', ['Overreach', 'Move the ladder', 'Stand on the top step', 'Lean far'], 1, 'Belt buckle between rails.'),
  ])

x('Drywall and finishing', '''
## Lifting and hanging
- Sheets weigh 50 to 100+ pounds. Use two people, a panel cart, and a drywall lift for ceilings.
- Stack sheets flat, or leaning on a wall at a slight angle, blocked so they can't fall. Falling drywall stacks have killed workers.
## Stilts and benches
- Stilts: only on clean floors free of debris, cords and openings. Not allowed by some job sites; check first.
- Baker scaffolds: lock wheels, use guardrails at the required heights, never move it with someone on it.
## Dust
- Use dust-control sanders with a HEPA vacuum, or wet sanding sponges. Wear a respirator for heavy sanding.
- Older joint compound and textured ceilings may contain asbestos. Test before you sand or scrape.''',
  videos=['floor_openings'],
  questions=[
      q('Drywall stacked against a wall should be:', ['Straight up', 'At a slight angle and blocked', 'Leaned on a person', 'Anywhere'], 1, 'Falling stacks crush.'),
      q('Drywall stilts are used only:', ['On clean floors with no openings', 'On stairs', 'Outdoors', 'On scaffolds'], 0, 'Trip and fall.'),
      q('Best way to control sanding dust:', ['Fan', 'HEPA dust-control sander or wet sponge', 'Broom', 'Leaf blower'], 1, 'Capture at the source.'),
      q('Textured ceilings in a 1975 home:', ['Scrape away', 'Test for asbestos first', 'Sand smooth', 'Ignore'], 1, 'Popcorn ceilings.'),
      q('Ceiling sheets are hung best with:', ['One person', 'A drywall lift', 'Your head', 'A bucket'], 1, 'Protect your back.'),
  ])

x('Flooring and tile', '''
## Cutting and grinding
- Wet saws: GFCI protection, keep cords off the wet floor, keep the blade guard on.
- Angle grinders for tile: the right blade for the RPM, the guard on, a two-handed grip, a face shield, and silica controls.
## Removal
- Tear-out of old tile and mortar beds: chipping hammers are loud and make silica dust. Use Table 1 controls and hearing protection.
- Carpet tack strip and staples: puncture and cut hazards. Gloves and knee pads.
## Finishes
- Floor finishes and adhesives can be flammable. Shut off pilot lights in the area, ventilate, and keep sparks away.
## Knees and back
- Knee pads, kneeling boards, and getting up every 20 to 30 minutes. Two-person carries for boxes of tile and rolls of vinyl.''',
  videos=['silica_jack', 'stone'],
  questions=[
      q('Wet tile saws must be plugged into:', ['Any outlet', 'GFCI-protected power', 'A light socket', 'A generator only'], 1, 'Water and electricity.'),
      q('Applying solvent-based floor finish, you should:', ['Leave pilot lights on', 'Shut off pilot lights and ventilate', 'Close windows', 'Smoke outside the door'], 1, 'Vapors ignite.'),
      q('Chipping out a mortar bed needs:', ['Silica controls and hearing protection', 'Nothing', 'Only gloves', 'A broom'], 0, 'Dust and noise.'),
      q('How often should you get up from kneeling work?', ['Every 20 to 30 minutes', 'Never', 'Once a day', 'Every 4 hours'], 0, 'Protect your knees.'),
      q('Angle grinder for tile should have:', ['No guard', 'The guard on and a two-handed grip', 'A bigger wheel than rated', 'One hand'], 1, 'Control.'),
  ])

x('Framing: wood', '''
## Nail guns in detail
- NIOSH found sequential-trigger nailers cut injury risk about in half compared to contact (bump) triggers. Our rule: full sequential trigger for framing.
- Never carry a nailer with your finger on the trigger, and never lower it by the hose.
- Watch for hidden objects (knots, metal hangers, other nails) and for nails going through thin material.
## Wall and roof work
- Brace walls as soon as they stand, and don't leave a wall unbraced overnight.
- Roof sheathing: install from the bottom up with toe boards or roof brackets on steep pitches, and fall protection.
- Don't stand on top plates or trusses without fall protection.
## Saw safety
- Worm drive and sidewinder saws kick back when the blade binds. Support both sides of the cut, keep the blade sharp, and stand to one side.''',
  videos=['nailer', 'five_falls'],
  questions=[
      q('Which nail gun trigger lowers injury risk?', ['Contact (bump) trigger', 'Full sequential trigger', 'No trigger', 'Bypassed trigger'], 1, 'NIOSH research.'),
      q('Carrying a nailer, keep your finger:', ['On the trigger', 'Off the trigger', 'On the nose', 'In the magazine'], 1, 'Accidental fire.'),
      q('A raised wall should be:', ['Braced right away', 'Left until tomorrow', 'Pushed to test it', 'Used as a ladder'], 0, 'Wind topples walls.'),
      q('Circular saw kickback is caused by:', ['A binding blade', 'Sharp blades', 'Good support', 'Gloves'], 0, 'Support both sides.'),
      q('Lowering a nailer from a roof:', ['By its hose', 'With a rope through the handle, unloaded or air off', 'Toss it', 'Drop it on grass'], 1, 'Never by the hose.'),
  ])

x('Framing: steel (light-gauge and structural)', '''
## Handling
- Bundles of studs and track flex and spring when the bands are cut. Cut bands while standing to the side, wearing gloves and eye protection.
- Long pieces need two people, especially on stairs and around corners.
## Fastening
- Self-drilling screws and powder-actuated tools: know what's behind the steel. Powder-actuated tools need operator training and certification from the maker (1926.302(e)).
## Electrical
- Steel framing conducts. Use grommets where cables pass through studs, and never let a screw pierce a cable.''',
  videos=['grinder', 'crane_super'],
  reads=['tools_std'],
  questions=[
      q('When cutting bands on a bundle of studs:', ['Stand in front', 'Stand to the side with gloves and glasses', 'Use your teeth', 'Kick it'], 1, 'Stored energy.'),
      q('Powder-actuated tools may be used by:', ['Anyone', 'Trained and certified operators only', 'Kids', 'Homeowners'], 1, '1926.302(e)(1).'),
      q('Cables through steel studs need:', ['Grommets or bushings', 'Nothing', 'Tape', 'Screws'], 0, 'Sharp edges cut insulation.'),
      q('Long steel studs on stairs should be carried by:', ['Two people', 'One person running', 'Dragging', 'Throwing'], 0, 'Control the load.'),
      q('A steel stud wall that a screw pierced a cable in:', ['Could be energized: report and fix it', 'Is fine', 'Is grounded so safe', 'Needs paint'], 0, 'Shock hazard.'),
  ])

# OSHA 10 card stays as it is (no extra content).


# ======================= NEW TRAININGS =======================
NEW = []


def new(**k):
    NEW.append(k)


new(title='Housekeeping, signs and barricades', category='core', osha_ref='29 CFR 1926.25, 1926.34, Subpart G (1926.200-203)',
    description='Keeping jobs clean and walkable, protecting the homeowner and the public, and using signs, tags and barricades.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''## Why housekeeping is a safety rule
- OSHA requires that scrap, debris, nails, and cords be kept clear of work areas, walkways and stairs during construction (1926.25). Slips and trips are some of the most common injuries on small jobs.
- Clean as you go. A job that's clean at every break is a job where nobody steps on a nail.
## Walkways, stairs and exits
- Keep stairs, halls and doorways clear. Never block an exit, an electrical panel or a fire extinguisher.
- Run cords along walls and across doorways with cord covers, not loose across walkways.
- Bend over or pull nails in used lumber. Put sharp scrap straight into a bin.
## Waste
- Use dumpsters or bins, and use a chute or lower debris by hand or line when it falls more than 20 feet. Never throw debris out windows without a closed chute.
- Keep oily rags, solvent rags and flammables in covered metal containers and take them off the job daily.
## Protecting the homeowner and the public
- Mark the work area. Keep children and pets out with doors, gates, tape or plastic.
- Cover holes, lock up tools and chemicals at the end of each day, and leave the area safe to walk through.
## Signs, tags and barricades (Subpart G)
- Danger signs (red): immediate hazards. Caution signs (yellow): possible hazards. Safety instruction signs (green): general information.
- "Do Not Operate" tags go on equipment that's out of service. Never remove someone else's tag.
- Use barricades and caution tape around open holes, excavations, overhead work and the swing radius of equipment.
- Flaggers working near traffic need training, high-visibility clothing and approved signs (1926.201 and the MUTCD).''',
    links=['signs_std'],
    questions=[
        q('Debris and nails in walkways are:', ['Fine until the end of the job', 'Required to be kept clear (1926.25)', 'The homeowner\'s problem', 'Only a problem outside'], 1, 'Clean as you go.'),
        q('Which may you block with materials?', ['The electrical panel', 'An exit door', 'A fire extinguisher', 'None of these'], 3, 'Keep them clear.'),
        q('Debris dropped more than 20 feet outside the building needs:', ['A closed chute', 'A loud warning', 'Nothing', 'A tarp'], 0, '1926.252(a).'),
        q('A red sign means:', ['General information', 'Immediate danger', 'Possible hazard', 'Exit'], 1, 'Danger signs are red.'),
        q('A yellow sign means:', ['Caution: a possible hazard', 'Danger', 'First aid', 'Nothing'], 0, 'Caution signs are yellow.'),
        q('Can you remove someone else\'s "Do Not Operate" tag?', ['Yes', 'No', 'If you are in a hurry', 'If the homeowner asks'], 1, 'Tags protect people.'),
        q('At the end of the day, open holes should be:', ['Left open', 'Covered or barricaded', 'Filled with debris', 'Marked with a stick'], 1, 'Protect the family and public.'),
        q('Extension cords across a doorway should be:', ['Loose', 'Under a cord cover or rerouted', 'Taped to the carpet', 'Hung at neck height'], 1, 'Trip hazard.'),
        q('Where do solvent-soaked rags go?', ['In a covered metal can, off the job daily', 'In the homeowner\'s trash', 'In a pile', 'In the truck cab'], 0, 'Spontaneous combustion.'),
        q('Who should be kept out of the work area?', ['Children and pets', 'The crew', 'The supervisor', 'Nobody'], 0, 'Protect the family.'),
    ])

new(title='Noise and hearing protection', category='core', osha_ref='29 CFR 1926.52, 1926.101',
    description='How loud is too loud, choosing and wearing earplugs and muffs, and protecting your hearing for life.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''## Why it matters
- Hearing loss from noise is permanent. It builds slowly, with no pain, and often comes with ringing in the ears (tinnitus).
- Construction is one of the noisiest trades. Circular saws, chop saws, nail guns, hammer drills, grinders, chipping hammers, compressors and generators are all loud enough to damage hearing.
## The rules
- OSHA's construction limit is 90 dBA averaged over 8 hours (1926.52). Every 5 dB louder halves the safe time: 95 dBA for 4 hours, 100 dBA for 2 hours, 105 dBA for 1 hour.
- When noise is over the limit, the company must reduce it if it can, and provide hearing protection (1926.101).
- NIOSH recommends protection starting at 85 dBA. Our rule: wear protection whenever you use power tools that are loud.
## Rule of thumb
- If you have to raise your voice to be heard by someone an arm's length away, it's 85 dBA or louder. Put protection on.
## Earplugs
- Foam plugs: roll them into a thin cylinder, pull your ear up and back, insert, and hold them for 20 to 30 seconds while they expand. A good fit makes your own voice sound louder.
- Plugs that stick out of your ear aren't sealing.
## Earmuffs
- Muffs are quick to put on and off. Hair, glasses frames and hats under the cushions break the seal.
- Use both plugs and muffs for very loud work, like chipping concrete or using powder-actuated tools.
## Reduce noise at the source
- Keep tools maintained, use quieter tools, set the generator or compressor far from where people work, and limit time near loud equipment.''',
    links=['hearing', 'noise'],
    questions=[
        q('OSHA\'s construction noise limit over 8 hours is:', ['70 dBA', '90 dBA', '120 dBA', 'There is none'], 1, '1926.52.'),
        q('Every 5 dB louder:', ['Doubles the safe time', 'Halves the safe time', 'Doesn\'t change anything', 'Is safer'], 1, '5 dB exchange rate.'),
        q('Hearing loss from noise is:', ['Temporary', 'Permanent', 'Cured by rest', 'Only in old people'], 1, 'It doesn\'t come back.'),
        q('You have to shout to someone at arm\'s length. That means:', ['It\'s quiet', 'It\'s loud enough to need hearing protection', 'Talk louder', 'Nothing'], 1, 'About 85 dBA or more.'),
        q('How do you insert a foam earplug?', ['Push it in without rolling', 'Roll it thin, pull the ear up and back, insert and hold', 'Just rest it in the ear', 'Cut it in half'], 1, 'Proper fit.'),
        q('Safety glasses under earmuff cushions:', ['Improve the seal', 'Can break the seal', 'Have no effect', 'Are required'], 1, 'Gaps leak noise.'),
        q('For chipping concrete with a jackhammer, use:', ['No protection', 'Plugs and muffs together', 'Cotton balls', 'Headphones with music'], 1, 'Double protection.'),
        q('Ringing in your ears after work means:', ['Nothing', 'Your ears were exposed to damaging noise', 'You need coffee', 'Good hearing'], 1, 'Tinnitus is a warning sign.'),
        q('The best first step to control noise:', ['Turn up the radio', 'Reduce it at the source, like moving the generator away', 'Ignore it', 'Work faster'], 1, 'Controls first.'),
        q('NIOSH recommends hearing protection starting at:', ['65 dBA', '85 dBA', '100 dBA', '140 dBA'], 1, 'NIOSH REL.'),
    ])

new(title='Carbon monoxide, generators and ventilation', category='core', osha_ref='29 CFR 1926.55, 1926.57, 1926.404(f)(3); OSHA CO guidance',
    description='Gas-powered tools, generators and heaters indoors, CO poisoning signs, and safe generator use.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''## The silent killer
- Carbon monoxide (CO) has no color, smell or taste. It comes from anything that burns fuel: generators, pressure washers, concrete saws, floor buffers, compressors, propane heaters, trucks, and bad water heater or furnace venting.
- It can kill in minutes in a closed space. Opening doors and windows or using fans is NOT enough to make gas engines safe indoors.
## Signs of CO poisoning
- Headache, dizziness, weakness, nausea, confusion, blurred vision, and passing out. Several people feeling sick at once indoors is a red flag.
- If you suspect CO: get everyone out to fresh air, call 911, and don't go back in. Turn off the source only if you can do it safely.
## Rules on our jobs
- No gas engines inside houses, garages, basements, crawlspaces, or any partly enclosed area. Use electric or battery tools.
- Generators go outside, at least 20 feet from doors, windows and vents, with the exhaust pointed away from the building.
- If fuel-burning equipment must run inside (rare), it takes a plan, mechanical ventilation, and a CO monitor with alarms. Call the office first.
- Bring a personal CO monitor on jobs with fuel-burning appliances, and when working in crawlspaces and basements.
## Generator electrical safety
- Never plug a generator into a house outlet (backfeeding). It can kill utility workers and neighbors. Only a transfer switch installed by an electrician connects a generator to a house.
- Use GFCI protection on generator outlets, keep it dry, and refuel it only after it's off and cool.
## Water heaters and furnaces
- After working on a gas appliance, check the vent: right size, pitched up, sealed, and drafting. A CO test of the area is best.''',
    links=['co', 'flood'],
    questions=[
        q('Carbon monoxide smells like:', ['Rotten eggs', 'Nothing: it has no smell', 'Gasoline', 'Smoke'], 1, 'You can\'t detect it without a monitor.'),
        q('Is it safe to run a gas pressure washer in a garage with the door open?', ['Yes', 'No', 'With a fan, yes', 'For 10 minutes'], 1, 'Open doors are not enough.'),
        q('Generators should be at least how far from doors and windows?', ['2 feet', '20 feet', 'Inside the garage', 'Under a window'], 1, 'Exhaust drifts inside.'),
        q('Several workers get headaches and dizziness in a basement. You:', ['Keep working', 'Get everyone out to fresh air and call 911', 'Take aspirin', 'Open one window'], 1, 'Likely CO.'),
        q('Backfeeding a house by plugging a generator into an outlet:', ['Is fine', 'Can kill utility workers and is not allowed', 'Saves time', 'Only for 1 hour'], 1, 'Use a transfer switch.'),
        q('Which tools are safe in a closed crawlspace?', ['Gas-powered saw', 'Electric or battery tools', 'Propane heater', 'Gas generator'], 1, 'No engines inside.'),
        q('When should you refuel a generator?', ['While running', 'When it\'s off and cooled down', 'Anytime', 'Indoors'], 1, 'Fire risk.'),
        q('After installing a gas water heater, check:', ['The paint color', 'That the vent is sealed, pitched up and drafting', 'Nothing', 'Only the water pressure'], 1, 'Bad venting = CO.'),
        q('A personal CO monitor is a good idea:', ['In crawlspaces and near fuel-burning appliances', 'Never', 'Only outdoors', 'Only in summer'], 0, 'Early warning.'),
        q('Which of these makes CO?', ['A battery drill', 'A propane heater', 'An LED light', 'A hand saw'], 1, 'Anything that burns fuel.'),
    ])

new(title='Emergency action and severe weather', category='core', osha_ref='29 CFR 1926.35, 1926.150; OSHA severe weather guidance',
    description='What to do in a fire, injury, gas leak, storm, lightning or tornado on a job.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''## Plan before the emergency
- Every job: know the street address (911 needs it), the nearest exit, where you'll meet outside, and where the closest emergency room is.
- Keep your phone charged and the office number saved.
- Know where the water main, gas meter and electric main are on the house you're working in.
## Fire
- Small fire, clear exit behind you, and you're trained? Use the extinguisher (PASS). Otherwise get out, close doors behind you, call 911, and meet at the meeting spot.
- Count heads at the meeting spot. Never go back in.
## Gas leak (rotten egg smell)
- Don't flip switches, start engines, or use a phone near the leak. Get everyone out, then call 911 and the gas company from outside.
- Shut the gas at the meter only if it's safe and you know how.
## Severe weather
- Check the forecast every morning. Secure loose materials, tarps and sheet goods before storms. Wind lifts plywood like a sail.
- Lightning: when thunder roars, go indoors. Get into a building or a hard-topped vehicle, off roofs, ladders, scaffolds and lifts. Wait 30 minutes after the last thunder.
- Tornado warning: go to the lowest floor of a sturdy building, in an interior room away from windows. Not a vehicle, not a mobile home.
- High wind: no work on lifts, scaffolds or roofs above the manufacturer's or company limit.
- Flooding: never drive through water on a road. Turn around, don't drown.
## After an emergency
- Call the office as soon as everyone's safe. Don't restart work until the area is checked.''',
    links=['weather', 'emergency'],
    questions=[
        q('911 will need first:', ['Your name', 'The job address', 'The homeowner\'s phone', 'Your truck plate'], 1, 'Know it before you start.'),
        q('You smell gas in a house. You:', ['Flip the lights on to look', 'Get everyone out, then call from outside', 'Light a match to find it', 'Keep working'], 1, 'Sparks ignite gas.'),
        q('After a fire alarm you meet outside. Someone is missing. You:', ['Go back in', 'Tell 911 and firefighters', 'Wait quietly', 'Leave'], 1, 'Never re-enter.'),
        q('When you hear thunder while on a roof:', ['Finish the row', 'Get down and indoors', 'Hold a metal ladder', 'Stand under a tree'], 1, 'When thunder roars, go indoors.'),
        q('How long after the last thunder before going back up?', ['5 minutes', '30 minutes', 'Right away', '2 hours'], 1, '30-minute rule.'),
        q('During a tornado warning the best place is:', ['A truck', 'An interior room on the lowest floor of a sturdy building', 'Under a tree', 'A mobile home'], 1, 'Interior, low, away from windows.'),
        q('Before a storm, plywood and tarps should be:', ['Left loose', 'Secured or brought in', 'Stacked on the roof', 'Ignored'], 1, 'Wind turns them into projectiles.'),
        q('A road ahead is flooded. You:', ['Drive through slowly', 'Turn around', 'Follow the car in front', 'Speed up'], 1, 'Turn around, don\'t drown.'),
        q('Use a fire extinguisher only when:', ['The fire is small and you have a clear exit', 'The room is full of smoke', 'Never', 'After everyone else leaves'], 0, 'Otherwise get out.'),
        q('After an emergency is over, you:', ['Restart work right away', 'Call the office and wait for the area to be checked', 'Go home without telling anyone', 'Post online'], 1, 'Check first.'),
    ])

new(title='Mental health and suicide prevention', category='core', osha_ref='OSHA Preventing Suicides in Construction; OSH Act General Duty Clause',
    description='Construction has one of the highest suicide rates. How to notice warning signs, start the talk, and get help.',
    renew_months=12, required_for_all=True, hands_on=False,
    lesson='''## Why this is a safety training
- Construction workers die by suicide at one of the highest rates of any industry, much higher than the rate of deaths from job injuries. Long days, chronic pain, injuries, layoffs, being away from family, and a "tough it out" culture all add up.
- Looking out for each other is part of working safely.
## Warning signs
- Talking about being a burden, feeling trapped, or having no reason to live.
- Pulling away from the crew, more drinking or drug use, big mood swings, giving away tools or belongings, saying goodbye.
- Being late or missing work more, more mistakes, risky behavior on the job.
## What you can do
- Ask directly and calmly: "Are you thinking about suicide?" Asking does not put the idea in their head. It shows you care.
- Listen without judging. Don't promise to keep it secret.
- Stay with them, and help them connect: call or text 988 (Suicide and Crisis Lifeline), or text HOME to 741741. Call 911 if there's immediate danger.
- Follow up the next day.
## For yourself
- Pain, injuries, money worries and stress are real. Talking to someone is a strength.
- [Owner: list any employee assistance program, health plan line or local resource here.]
## At work
- Nobody will be punished for asking for help. Talk to the owner privately any time.''',
    links=['suicide', 'r:suicide'],
    questions=[
        q('Compared to other industries, construction\'s suicide rate is:', ['Among the highest', 'The lowest', 'Average', 'Unknown'], 0, 'Why this training exists.'),
        q('Asking someone directly if they\'re thinking about suicide:', ['Puts the idea in their head', 'Shows you care and can open the door to help', 'Is against the rules', 'Should never be done'], 1, 'Ask directly.'),
        q('The Suicide and Crisis Lifeline number is:', ['411', '988', '311', '211'], 1, 'Call or text 988.'),
        q('Which is a warning sign?', ['Giving away tools and saying goodbye', 'Taking lunch', 'Asking for training', 'Wearing a hard hat'], 0, 'Take it seriously.'),
        q('A coworker tells you they want to die and asks you to keep it secret. You:', ['Keep the secret', 'Stay with them and help them get help', 'Laugh it off', 'Ignore it'], 1, 'Don\'t promise secrecy.'),
        q('If someone is in immediate danger:', ['Call 911', 'Wait until tomorrow', 'Send a text later', 'Leave'], 0, 'Emergency.'),
        q('After helping a coworker connect with help, you should:', ['Never mention it again', 'Follow up with them', 'Tell everyone', 'Avoid them'], 1, 'Follow up.'),
        q('More drinking and pulling away from the crew can be:', ['Normal and nothing', 'Warning signs worth a check-in', 'A reason to fire them', 'Funny'], 1, 'Check in.'),
        q('Will you get in trouble for asking for help?', ['Yes', 'No', 'Only once', 'Only if busy'], 1, 'Asking for help is a strength.'),
        q('Text line for crisis support:', ['Text HOME to 741741', 'Text STOP', 'Text 911 only', 'There is none'], 0, 'Crisis Text Line.'),
    ])

new(title='Nail guns and powder-actuated tools', category='core', osha_ref='29 CFR 1926.302(b), 1926.302(e); NIOSH/OSHA Nail Gun Safety guide',
    description='Trigger types, the 6 big causes of nail gun injuries, and the extra rules for powder-actuated tools.',
    renew_months=12, required_for_all=True, hands_on=True,
    lesson='''## Why nail guns hurt so many people
- NIOSH counts about 37,000 nail gun injuries treated in emergency rooms each year. Most are to the hands and fingers; some are to the eyes, head and chest, and some are fatal.
- The biggest single factor is the trigger type.
## Trigger types
- Full sequential: the nose must be pressed first, then the trigger pulled, for each nail. This is the safest and is our standard.
- Contact (bump) trigger: fires whenever the nose and trigger are both pressed, in any order. Holding the trigger and bumping can double-fire or fire when you bump something by accident.
- Single-actuation and other trigger types fall in between. Check the tool's label.
## The six main causes of injury
- 1. Unintended firing with a contact trigger. 2. Double fire on recoil. 3. Holding the trigger while carrying or climbing. 4. Nail goes through the work and hits your hand behind it. 5. Ricochet off knots, metal or hard surfaces. 6. Bypassing the safety.
## Rules
- Keep your free hand at least 12 inches from the nailing point. Use clamps, not your hand, to hold small pieces.
- Disconnect the air (or remove the battery) before clearing jams, adjusting, or leaving the tool. Never carry it with your finger on the trigger.
- Wear Z87+ safety glasses (and hearing protection). People around you need them too.
- Report every nail gun injury, even small ones. Nails can carry dirt and debris deep into tissue and cause infection.
## Powder-actuated tools (PATs)
- PATs use a gunpowder load to fire a fastener into concrete or steel. Only workers trained and certified for the specific tool may use them (1926.302(e)).
- Test the tool every day before loading. Load it only just before firing, and never leave a loaded tool unattended.
- Never point it at anyone, loaded or not. Hold it perpendicular to the work.
- Don't fire into easily penetrated material, brittle material, or near edges (follow the maker's spacing). Not in explosive or flammable atmospheres.
- Use the right power level; start with the lowest. Misfire: hold the tool against the work for 30 seconds, then try again; if it misfires again, hold 30 seconds and remove the load per the manual.''',
    links=['nailer', 'nailgun_guide', 'tools_std'],
    questions=[
        q('Which trigger is safest and our standard?', ['Contact (bump)', 'Full sequential', 'Any', 'Bypassed'], 1, 'Halves the injury risk.'),
        q('Keep your free hand at least how far from the nailing point?', ['12 inches', '2 inches', 'Right behind the board', 'Does not matter'], 0, 'Nails go through.'),
        q('Before clearing a nail gun jam:', ['Disconnect the air or remove the battery', 'Pull the trigger', 'Point it at your foot', 'Hit it'], 0, 'Remove the energy.'),
        q('A nail hits a knot and flies off. That is a:', ['Ricochet', 'Misfire', 'Double fire', 'Normal shot'], 0, 'Watch for knots and metal.'),
        q('Can anyone use a powder-actuated tool?', ['Yes', 'No, only trained and certified operators', 'Only on weekends', 'Only homeowners'], 1, '1926.302(e)(1).'),
        q('When should a PAT be loaded?', ['At the start of the day', 'Just before firing', 'Overnight', 'Never'], 1, 'No loaded tools left around.'),
        q('After a PAT misfire you should:', ['Look into the barrel', 'Hold it against the work 30 seconds, then follow the manual', 'Throw it', 'Fire it in the air'], 1, 'Hang fire.'),
        q('Who needs safety glasses when someone nails nearby?', ['Only the person nailing', 'Everyone nearby', 'Nobody', 'Only the supervisor'], 1, 'Ricochets travel.'),
        q('A small nail puncture in your finger:', ['Ignore it', 'Report it and get it checked', 'Tape it and keep going', 'Pull it out with pliers and forget it'], 1, 'Infection risk.'),
        q('Holding the trigger on a contact-trigger nailer while climbing a ladder can:', ['Fire a nail if the nose bumps something', 'Never fire', 'Save time safely', 'Lock the tool'], 0, 'Unintended firing.'),
    ])

new(title='Cranes, boom trucks and rigging awareness', category='equipment', osha_ref='29 CFR 1926 Subpart CC (1926.1400-1442), 1926.251',
    description='Working around material deliveries, boom trucks and cranes: power lines, swing radius, signals and rigging basics.',
    renew_months=24, required_for_all=False, hands_on=False,
    lesson='''## When this applies to us
- Roof trusses, shingles, drywall and steel are often delivered by boom trucks or cranes, and we may set trusses or beams with a crane on bigger jobs.
- This is awareness training. Operating a crane takes operator certification (1926.1427). Rigging a load for a crane takes a qualified rigger, and signaling takes a qualified signal person (1926.1428).
## Power lines: the number one crane killer
- Before a crane or boom truck sets up, the work zone and power lines are identified. If any part could get within 20 feet of a line up to 350 kV, extra precautions are required: de-energize, a dedicated spotter, warning lines, and more (1926.1408).
- Never touch a crane, its load line or the load while the boom is near a power line. If a boom contacts a line, stay away and keep others away. The operator stays in the cab unless there's a fire.
## Swing radius and suspended loads
- Barricade the swing radius of the crane's counterweight. People have been crushed between the rotating upper and a fixed object.
- Never walk or work under a suspended load. Use tag lines to control a load, not your hands.
## Signals
- One person signals, and it's agreed who. Anyone may give the emergency stop signal.
- Use standard hand signals, or radios when the operator can't see.
## Rigging basics
- Inspect slings and rigging before each shift. Remove from service: cut or frayed web slings, broken wires or kinks in wire rope, stretched or cracked hooks and shackles, missing tags.
- Know the load weight and the sling's rated capacity at the angle you're using. Low sling angles greatly increase the load on each leg.
- Keep hands and fingers out of pinch points as slack is taken up.''',
    links=['crane_lines', 'crane_contact', 'swing_crane', 'truck_crane', 'crane_super', 'cranes'],
    questions=[
        q('Who may operate a crane?', ['Anyone with a license to drive', 'A certified operator', 'The homeowner', 'The rigger'], 1, '1926.1427.'),
        q('If part of the crane could get within how many feet of a power line up to 350 kV, extra precautions are required?', ['5 feet', '20 feet', '100 feet', 'No rule'], 1, '1926.1408.'),
        q('A crane boom touches a power line. You should:', ['Run and grab the load', 'Stay away and keep others away', 'Touch the truck to ground it', 'Climb in the cab'], 1, 'The ground can be energized.'),
        q('The counterweight swing radius should be:', ['A walkway', 'Barricaded', 'A break area', 'Ignored'], 1, 'Crush zone.'),
        q('To guide a suspended truss into place:', ['Stand under it', 'Use tag lines and stay out from under it', 'Grab it with both hands', 'Ride it'], 1, 'Tag lines.'),
        q('Who can give the emergency stop signal?', ['Only the signal person', 'Anyone', 'Only the operator', 'Nobody'], 1, 'Anyone may stop it.'),
        q('A web sling with a cut edge should be:', ['Used for light loads', 'Removed from service', 'Taped', 'Turned over'], 1, 'Inspect before each shift.'),
        q('A lower sling angle:', ['Reduces the load on each leg', 'Increases the load on each leg', 'Makes no difference', 'Is always safer'], 1, 'Sling angle factor.'),
        q('Hands should be kept where when slack is taken up?', ['On the sling at the hook', 'Out of pinch points', 'Under the load', 'Inside the shackle'], 1, 'Pinch points.'),
        q('Before using a crane, rigging should be inspected:', ['Each shift', 'Once a year', 'Never', 'Only new rigging'], 0, '1926.251.'),
    ])

new(title='Roofing', category='trade', osha_ref='29 CFR 1926.500-503 (incl. 1926.501(b)(10), (b)(11), (b)(13)), 1926.1053, 1926.451',
    description='Tear-off, reroofing, shingles and low-slope roofs: fall protection, ladders, material handling, heat and power lines.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''## Falls are the big one
- Roofing has one of the highest fall death rates in construction. Fall protection is required at 6 feet or more.
- Steep roofs (more than 4 in 12): guardrails with toe boards, safety nets, or personal fall arrest. Roof brackets and toe boards help footing but don't count as fall protection alone.
- Low-slope roofs: guardrails, nets, fall arrest, warning lines with a safety monitor, or (on roofs 50 feet wide or less) a safety monitor alone.
- Anchors: use a rated roof anchor installed per the maker, through the sheathing into a rafter or truss. Install it from a ladder or protected position before you walk the roof.
- Skylights and roof openings are holes. Screen or cover them.
## Ladders and access
- The ladder extends 3 feet above the eave, tied off at the top. Get on and off at the ladder only, not by stepping around the top.
- Raise materials with a hoist, conveyor, or delivery boom, not on your shoulder up a ladder.
## Tear-off
- Old shingles and nails go down a covered chute or are lowered, not thrown. Keep the drop zone barricaded.
- Walk on clean, swept decking. Wet, frosty or dusty roofs are slippery; wait or use extra protection.
- Check for rotten decking before walking. Step on rafters.
## Materials and tools
- Bundles of shingles weigh 60 to 80 pounds. Spread them out on the roof along the ridge so they don't overload or slide.
- Nail gun rules apply. Disconnect the hose before moving across the roof.
- Torch-applied roofing and hot asphalt need hot work rules and specific training.
## Heat and power lines
- Roofs can be 30 degrees hotter than the air. Start early, drink water, and rest in shade.
- Look up before you lift: service drops land at the roof edge. Fiberglass ladders only.''',
    links=['reroofing', 'skylights', 'res_falls', 'pfas', 'falls_book'],
    questions=[
        q('Fall protection on a residential roof starts at:', ['6 feet', '10 feet', '20 feet', 'Never'], 0, '1926.501(b)(13).'),
        q('Do roof brackets alone count as fall protection on a steep roof?', ['Yes', 'No', 'Only in summer', 'Only for shingles'], 1, 'Footing aid, not protection.'),
        q('A skylight on a roof is:', ['Safe to step on', 'A hole that must be covered or screened', 'Decoration', 'A good anchor'], 1, 'People fall through.'),
        q('A roof anchor should be installed:', ['Into the sheathing only', 'Through the sheathing into framing, per the maker', 'On the gutter', 'On a vent pipe'], 1, 'Rated anchor.'),
        q('How far must the ladder extend above the eave?', ['1 foot', '3 feet', 'Flush', '10 feet'], 1, '1926.1053(b)(1).'),
        q('Tear-off debris should go:', ['Thrown off the edge', 'Down a covered chute or lowered', 'Into the gutters', 'On the lawn'], 1, 'Falling debris.'),
        q('Shingle bundles on a roof should be:', ['Stacked in one tall pile', 'Spread along the ridge', 'Placed at the edge', 'Thrown up'], 1, 'Spread the load.'),
        q('A frosty roof in the morning:', ['Is fine', 'Is slippery: wait or add protection', 'Has better grip', 'Should be walked fast'], 1, 'Slips.'),
        q('Roof surfaces in summer can be:', ['Cooler than the air', 'Up to 30 degrees hotter than the air', 'The same', 'Freezing'], 1, 'Heat stress.'),
        q('Carrying bundles up a ladder on your shoulder:', ['Is best practice', 'Should be replaced by a hoist or delivery boom', 'Is required', 'Is safe with one hand'], 1, 'Three points of contact.'),
    ])

new(title='Concrete and masonry', category='trade', osha_ref='29 CFR 1926 Subpart Q (1926.700-706), 1926.1153, 1926.702',
    description='Pouring, finishing, block and stone: rebar, formwork, cement burns, silica, saws and lifting.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''## Cement burns
- Wet concrete, mortar and grout are caustic. Kneeling in it or getting it in boots and gloves can cause deep chemical burns that you won't feel at first.
- Wear waterproof gloves, boots and knee pads. Keep it out of boots (pants over boot tops). Wash skin with clean water right away. Flush eyes for 15 minutes.
## Rebar and formwork
- All protruding rebar must be guarded to prevent impalement (1926.701(b)). Use rebar caps rated for impalement, or bend it over.
- Forms and shores must support all loads until the concrete is strong enough. Don't remove forms or shores until the concrete has gained enough strength.
- Only people needed for the work are allowed behind a masonry wall under construction. A limited access zone is set up along the wall (1926.706): the height of the wall plus 4 feet.
- Masonry walls over 8 feet must be braced against wind until permanent support is in place.
## Tools
- Concrete saws, core drills, chipping hammers and grinders: follow silica Table 1 and wear hearing protection.
- Bull floats near power lines: use non-conductive handles.
- Mixers and power trowels: guards on, switches that stop the machine when released, and lockout before cleaning the drum.
- Never ride a concrete bucket, and never stand under it.
## Lifting
- An 8-inch block weighs 35 to 40 pounds; bags of mix 50 to 80 pounds. Use carts, mixers close to the work, and two-person lifts. Keep stacks stable and close to your work height.
## Stone
- Natural stone is heavy, sharp and often high in silica. Lift with help, use gloves, and wet cut.''',
    links=['stone', 'silica_masonry', 'silica_saw', 'silica_jack', 'concrete_std'],
    questions=[
        q('Wet concrete on skin can cause:', ['A tan', 'Chemical burns', 'Nothing', 'Stronger skin'], 1, 'Cement is caustic.'),
        q('Protruding rebar must be:', ['Left alone', 'Guarded against impalement', 'Painted', 'Cut sharp'], 1, '1926.701(b).'),
        q('Concrete in your eye: flush for at least', ['15 minutes', '1 minute', '10 seconds', 'No need'], 0, 'Flush long.'),
        q('The limited access zone for a masonry wall is:', ['The wall height plus 4 feet', '2 feet', 'There is none', '100 feet'], 0, '1926.706(a).'),
        q('A masonry wall over 8 feet tall under construction must be:', ['Braced against wind', 'Left alone', 'Painted', 'Leaned on'], 0, 'Wind collapse.'),
        q('Can you ride a concrete bucket?', ['Yes', 'No', 'Only at low height', 'Only with a harness'], 1, '1926.702(e).'),
        q('Before cleaning a mixer drum:', ['Lock it out', 'Reach in while it turns', 'Use your hand', 'Add water and stir'], 0, 'Caught-in hazard.'),
        q('Cutting block with a gas saw: control silica with', ['Water on the blade per Table 1', 'A fan', 'Nothing', 'Holding your breath'], 0, 'Table 1.'),
        q('Bull float handles near power lines should be:', ['Aluminum', 'Non-conductive', 'Extra long metal', 'Any'], 1, 'Electrocution.'),
        q('Keep concrete out of your boots by:', ['Tucking pants in', 'Wearing pants over boot tops', 'Going barefoot', 'Nothing'], 1, 'Cement burns.'),
    ])

new(title='Demolition', category='trade', osha_ref='29 CFR 1926 Subpart T (1926.850-860), 1926.62, 1926.1101, 1926.1153',
    description='Interior and selective demolition: surveys, utilities, hazardous materials, structural stability, debris and dust.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''## Before any demolition
- OSHA requires an engineering survey by a competent person before demolition to check the condition of the structure and the chance of unplanned collapse (1926.850(a)). On small jobs, the job lead does a walk-through and calls the office with any doubts.
- Shut off, cap or control all utilities: electric, gas, water, steam, sewer. Confirm with a tester; don't trust labels. Tell the homeowner what's off.
- Look for hazardous materials: lead paint (pre-1978), asbestos (popcorn ceilings, old flooring, insulation), mold, and PCBs in old light ballasts. Test first if you suspect them.
## Structure
- Don't remove a wall until you know whether it's load-bearing. Shore or brace first, and get the office's okay.
- Work from the top down. Don't cut through floor joists, beams or studs without a plan.
- Watch for weakened floors after water damage, rot or termites.
## Openings and debris
- Holes in floors used for dropping debris need guardrails, or an enclosed chute.
- Chutes at an angle of more than 45 degrees must be enclosed. Keep the area at the bottom of a chute barricaded.
- Don't overload floors with debris.
## Tools and dust
- Reciprocating saws, hammers, pry bars, chipping hammers. Wear a face shield over glasses, cut-resistant gloves, and puncture-resistant boots.
- Silica Table 1 controls for concrete and masonry. HEPA vacuums for cleanup. Wet methods where possible.
- Hearing protection for hammers and saws.
## Hidden hazards
- Wires and pipes in walls: cut a small inspection hole first and look.
- Nails in debris: bend them over or pull them.''',
    links=['silica_jack', 'demo_std'],
    questions=[
        q('Before demolition starts, OSHA requires:', ['An engineering survey of the structure', 'Nothing', 'A permit from the neighbor', 'A party'], 0, '1926.850(a).'),
        q('Utilities should be:', ['Left on', 'Shut off, capped or controlled, and verified', 'Turned off by the homeowner only', 'Ignored'], 1, 'Gas and electric kill.'),
        q('Before removing a wall you must know:', ['Its color', 'Whether it is load-bearing', 'Its age only', 'Nothing'], 1, 'Collapse.'),
        q('Demolition generally proceeds:', ['From the bottom up', 'From the top down', 'Randomly', 'Middle first'], 1, 'Stability.'),
        q('Chutes steeper than 45 degrees must be:', ['Open', 'Enclosed', 'Painted', 'Removed'], 1, '1926.852(a).'),
        q('Before cutting into a wall, check for:', ['Wires and pipes, with a small inspection hole', 'Paint color', 'Nothing', 'Ants'], 0, 'Hidden hazards.'),
        q('Old light ballasts may contain:', ['PCBs', 'Gold', 'Water', 'Nothing'], 0, 'Hazardous waste.'),
        q('Debris floor openings need:', ['Guardrails or an enclosed chute', 'Nothing', 'A sign only', 'A tarp'], 0, 'Fall hazard.'),
        q('Clean up demolition dust with:', ['A leaf blower', 'A HEPA vacuum or wet methods', 'Dry sweeping', 'Compressed air'], 1, 'Silica and lead.'),
        q('Floors with water damage or rot:', ['Are fine', 'May be weak: check before loading or walking', 'Are stronger', 'Should be jumped on'], 1, 'Collapse.'),
    ])

new(title='HVAC', category='trade', osha_ref='29 CFR 1926 Subparts K, J, Subpart X, 1926.59; EPA Section 608 (40 CFR 82 Subpart F)',
    description='Furnaces, AC units, mini-splits and ductwork: electrical, refrigerants, brazing, attic heat and roofs.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''## Electrical
- Condensers, air handlers and furnaces have 120/240-volt power and capacitors that hold a charge after power is off. Lock out the disconnect, test dead, and discharge capacitors with a proper tool.
- New circuits and disconnects go to our licensed electrician.
## Refrigerants
- Only EPA Section 608 certified technicians may open refrigerant circuits or buy most refrigerants. Venting refrigerant is illegal.
- Refrigerant can cause frostbite, and in a small space it displaces oxygen. Ventilate and wear gloves and goggles.
- Newer A2L refrigerants (like R-454B and R-32) are mildly flammable. Follow the maker's rules: no ignition sources, proper tools, leak checks.
## Brazing and soldering
- Hot work rules: clear combustibles, heat shields, extinguisher, fire watch for 30 minutes.
- Purge with nitrogen, never oxygen. Oxygen in a line with oil can explode.
## Attics and crawlspaces
- Attic temperatures can pass 130 degrees F in summer. Work early, limit time, take water, and have someone check on you.
- Step only on joists or boards. Ceiling drywall won't hold you.
- Watch for nails through the roof deck, wasps, rodents, and old vermiculite insulation (possible asbestos).
## Rooftop and ladders
- Roof units: fall protection at 6 feet or more, or follow the roof's rules. Ladders extended 3 feet above the edge and tied off.
## Ductwork
- Sheet metal edges cut deep. Cut-resistant gloves and sleeves. Deburr cut edges.
- Fiberglass duct board and insulation irritate skin and lungs. Long sleeves and a dust mask.''',
    links=['heat', 'loto', 'epa608'],
    questions=[
        q('Who may open a refrigerant circuit?', ['Any employee', 'An EPA Section 608 certified technician', 'The homeowner', 'Nobody ever'], 1, 'EPA rule.'),
        q('After turning off an AC condenser, the capacitor:', ['Is always safe', 'May still hold a charge', 'Is cold', 'Is unplugged'], 1, 'Discharge it.'),
        q('Venting refrigerant to the air is:', ['Fine', 'Illegal', 'Required', 'Only legal on Sundays'], 1, 'Clean Air Act.'),
        q('Purge lines while brazing with:', ['Oxygen', 'Nitrogen', 'Compressed shop air', 'Acetylene'], 1, 'Oxygen + oil can explode.'),
        q('A2L refrigerants are:', ['Mildly flammable', 'Completely inert', 'Water', 'Explosives'], 0, 'Keep ignition sources away.'),
        q('In an attic, step only on:', ['Ceiling drywall', 'Joists or boards', 'Insulation', 'Ducts'], 1, 'Falls through ceilings.'),
        q('Summer attic temperatures can pass:', ['80 F', '130 F', '60 F', '200 F every day'], 1, 'Heat stress.'),
        q('Refrigerant leaking in a small closet can:', ['Displace oxygen', 'Add oxygen', 'Do nothing', 'Cool you safely'], 0, 'Ventilate.'),
        q('Sheet metal duct edges need:', ['Bare hands', 'Cut-resistant gloves and deburring', 'Nothing', 'Paint'], 1, 'Lacerations.'),
        q('Before working on a furnace, you:', ['Lock out the disconnect and test dead', 'Just open it', 'Turn the thermostat down', 'Unscrew the gas line'], 0, 'Lockout.'),
    ])

new(title='Exterior: siding, gutters, windows and doors', category='trade', osha_ref='29 CFR 1926.1053, 1926.451-452, 1926.501, 1926.416',
    description='Ladders, ladder jacks and pump jacks, power lines, glass and heavy doors, and lead paint on older homes.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''## Ladders and power lines
- Look up first. The service drop to the house and nearby lines are the biggest danger when moving long ladders, gutters, downspouts and siding.
- Fiberglass ladders only near lines. Keep everything at least 10 feet from lines up to 50 kV. Two people carry and raise long ladders.
- Use ladder stabilizers (standoffs) to keep ladders off gutters and give a wider top.
## Ladder jacks and pump jacks
- Ladder jack scaffolds: planks no more than 20 feet above the ground, ladders secured, and planks overlapping at least 12 inches. Not for heavy loads.
- Pump jack scaffolds: rated for 500 pounds between poles, poles no more than 10 feet apart, braced, and fall protection at 10 feet or more.
## Siding and trim
- Fiber cement siding contains silica. Cut with shears, score-and-snap, or a saw with dust collection per Table 1. Never dry cut with a regular blade.
- Old asbestos cement siding: don't break, drill or cut it. Stop and call the office.
- Pre-1978 homes: lead-safe RRP rules for scraping and removing painted trim.
## Windows and doors
- Window replacement in pre-1978 homes is always covered by RRP.
- Large windows, sliding glass doors and steel doors are two-person lifts. Glass is heavier than it looks and cuts deep. Use suction cups and cut-resistant gloves and sleeves.
- Working from inside at an open window opening on an upper floor is a fall hazard. Use guardrails or fall protection when you're near an opening with a drop of 6 feet or more.
## Gutters
- Clean gutters from the ladder or a lift, not from the roof edge. Move the ladder often instead of overreaching.''',
    links=['ladder_lines', 'ladders', 'prevent_falls'],
    questions=[
        q('Before raising a long ladder near a house, look for:', ['Birds', 'The service drop and power lines', 'Mailboxes', 'Nothing'], 1, 'Electrocution.'),
        q('Ladder stabilizers help by:', ['Keeping the ladder off the gutter and widening the top', 'Making it taller', 'Nothing', 'Holding paint'], 0, 'Stability.'),
        q('Ladder jack scaffold planks must be no higher than:', ['20 feet', '50 feet', '6 feet', 'No limit'], 0, '1926.452(k)(1).'),
        q('Cutting fiber cement siding dry with a regular blade:', ['Is fine', 'Makes silica dust: use shears, score-snap or dust collection', 'Is required', 'Is quieter'], 1, 'Table 1.'),
        q('You find old asbestos cement siding to remove. You:', ['Break it with a hammer', 'Stop and call the office', 'Drill it', 'Saw it'], 1, 'Don\'t disturb it.'),
        q('Window replacement on a 1965 house:', ['Is covered by RRP', 'Is not covered', 'Only if more than 100 windows', 'Only if painted pink'], 0, 'Always covered.'),
        q('A large sliding glass door is:', ['A one-person carry', 'A two-person lift with suction cups and gloves', 'Thrown', 'Rolled'], 1, 'Heavy and sharp.'),
        q('Pump jack poles must be no more than how far apart?', ['10 feet', '30 feet', '50 feet', 'No limit'], 0, '1926.452(j)(3).'),
        q('Cleaning gutters, you should:', ['Work from the roof edge', 'Move the ladder often instead of overreaching', 'Lean out far', 'Stand on the gutter'], 1, 'Overreaching causes falls.'),
        q('Working inside at an upper-floor window opening with a 6 ft+ drop needs:', ['Guardrails or fall protection', 'Nothing', 'Faster work', 'A fan'], 0, 'Fall hazard.'),
    ])

new(title='Insulation and attic work', category='trade', osha_ref='29 CFR 1926.1101, 1926.59, 1926.103, Subpart K; OSHA heat guidance',
    description='Attics and crawlspaces: heat, falling through ceilings, fiberglass, spray foam, vermiculite and wiring.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''## Moving around
- Step only on joists or walk boards you lay down. Ceiling drywall will not hold you. Falling through a ceiling can kill.
- Use a good work light. Watch for nails through the roof deck above your head, and wear a bump cap.
- Plan your way out. Keep cords and hoses out of your exit path.
## Heat
- Summer attics can pass 130 degrees F. Work early in the day, limit time, take water and cooling, and have a partner check on you.
## Vermiculite
- Loose, pebbly gray-brown or gold insulation may be vermiculite, and some vermiculite contains asbestos. Don't disturb it. Stop and call the office.
## Fiberglass and mineral wool
- Irritates skin, eyes and lungs. Long sleeves, gloves, safety glasses or goggles, and an N95 or better.
## Spray foam
- Spray foam chemicals (isocyanates) can cause asthma and severe allergic reactions that last for life. Only trained installers spray, with supplied air or the respirator the maker requires.
- Everyone else, and the family, stay out of the area during spraying and for the re-entry time on the product's instructions (often 24 hours). Ventilate.
## Electrical
- Look out for old knob-and-tube wiring, damaged cables and junction boxes without covers. Don't bury knob-and-tube wiring in insulation. Report it.
- Keep insulation away from recessed lights unless they're IC-rated, and from chimneys and flues (follow clearance rules).
## Crawlspaces
- Check for standing water, wiring, animals and mold. CO from gas tools: battery or electric only.''',
    links=['heat', 'confined_res'],
    questions=[
        q('In an attic you may walk on:', ['Ceiling drywall', 'Joists or walk boards', 'Insulation', 'Ductwork'], 1, 'Falls through ceilings.'),
        q('Gray-brown pebbly loose insulation might be:', ['Vermiculite, possibly with asbestos', 'Cotton', 'Mulch', 'Safe to vacuum'], 0, 'Don\'t disturb.'),
        q('Spray foam chemicals can cause:', ['Lifelong asthma and allergies', 'Nothing', 'Better breathing', 'Only bad smells'], 0, 'Isocyanates.'),
        q('After spraying foam, the family stays out:', ['For the re-entry time on the product instructions', 'For 5 minutes', 'Not at all', 'Until lunch'], 0, 'Off-gassing.'),
        q('Knob-and-tube wiring should be:', ['Buried in insulation', 'Reported and not covered', 'Cut', 'Painted'], 1, 'Fire risk.'),
        q('Non-IC recessed lights need:', ['Insulation packed around them', 'Clearance from insulation', 'Nothing', 'Tape'], 1, 'Fire risk.'),
        q('Working with fiberglass, wear:', ['Shorts', 'Long sleeves, gloves, eye protection and a mask', 'Nothing', 'Sandals'], 1, 'Irritant.'),
        q('Summer attic work should be done:', ['At 3 PM', 'Early in the day with breaks and water', 'Without telling anyone', 'Without water'], 1, 'Heat.'),
        q('Nails through the roof deck call for:', ['A bump cap and care', 'Nothing', 'Standing up fast', 'Bare head'], 0, 'Head injuries.'),
        q('Gas-powered tools in a crawlspace:', ['Fine', 'No: CO hazard, use battery or electric', 'Only small ones', 'Only in winter'], 1, 'Carbon monoxide.'),
    ])

new(title='Finish carpentry and cabinets', category='trade', osha_ref='29 CFR 1926 Subpart I (1926.300-307), 1926.302(b), 1926.250',
    description='Trim, doors, cabinets and built-ins: table and miter saws, routers, finish nailers, wood dust and lifting.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''## Table saws
- Use the blade guard and riving knife. Push sticks for anything narrower than 6 inches.
- Stand to one side of the blade to stay out of the kickback path. Never reach over or behind a running blade.
- Use the fence for rips and the miter gauge or a sled for crosscuts, never both at once.
- Blade height: just above the work.
## Miter saws
- Hold the work against the fence with your hand outside the marked no-hands zone (at least 6 inches from the blade).
- Let the blade come to a full stop before raising it.
- Support long boards on both sides.
## Routers and oscillating tools
- Climb cutting causes kickback. Feed against the bit rotation. Clamp the work.
- Unplug before changing bits or blades.
## Finish nailers
- Brad and finish nails go through thin trim and into fingers. Keep your hand clear of the nail path, and watch for nails blowing out the side of the trim.
## Wood dust
- Wood dust, especially from hardwoods and MDF, irritates the lungs and is linked to cancer. Use dust collection and a mask when sanding or cutting a lot.
## Cabinets
- Upper cabinets: two people, or a cabinet lift or jack. Screw into studs, not drywall anchors.
- Anti-tip brackets on tall cabinets and furniture.
- Countertops: stone and quartz tops are very heavy, and cutting them makes high silica dust (quartz has up to 90% silica). Leave cutting to the fabricator unless you follow Table 1.''',
    links=['nailer', 'grinder'],
    questions=[
        q('Where should you stand at a table saw?', ['Directly behind the blade', 'To one side of the blade', 'In front of the outfeed', 'Anywhere'], 1, 'Kickback path.'),
        q('A narrow rip under 6 inches needs:', ['Your fingers', 'A push stick', 'No guard', 'Speed'], 1, 'Keep hands away.'),
        q('Rip fence and miter gauge used together:', ['Is good', 'Should never be done', 'Is required', 'Is faster'], 1, 'Binding and kickback.'),
        q('With a miter saw, raise the blade:', ['Right away', 'After the blade fully stops', 'While cutting', 'Never'], 1, 'Spinning blade injuries.'),
        q('Before changing a router bit:', ['Unplug the router', 'Keep it running', 'Hold the switch', 'Ask a friend to hold it'], 0, 'Remove energy.'),
        q('Upper cabinets should be fastened into:', ['Drywall anchors', 'Studs', 'Tape', 'Ceiling'], 1, 'Weight.'),
        q('Engineered quartz countertops contain:', ['Up to 90% silica', 'No silica', 'Only wood', 'Lead'], 0, 'Silicosis epidemic among fabricators.'),
        q('MDF dust:', ['Is harmless', 'Is a lung irritant: collect it and wear a mask', 'Is edible', 'Is only a fire risk'], 1, 'Wood dust.'),
        q('Router feed direction:', ['Against the bit rotation', 'With the bit rotation (climb cut) always', 'Random', 'Backwards'], 0, 'Climb cuts kick back.'),
        q('Tall cabinets and bookshelves need:', ['Anti-tip brackets', 'Nothing', 'More shelves', 'Wheels'], 0, 'Tip-overs crush kids.'),
    ])

new(title='Water heaters and gas appliances', category='trade', osha_ref='29 CFR 1926.20, 1926.417, 1926.250, 1926.352, 1926.59; NFPA 54 (fuel gas code)',
    description='Removing and installing gas and electric water heaters and connecting gas appliances: lifting, gas, venting, CO and scalding.',
    renew_months=12, required_for_all=False, hands_on=True,
    lesson='''## Before you start
- Check local permit and code rules. Many jurisdictions require a permit and inspection for water heater replacement.
- Shut off: gas at the appliance valve, or the breaker for electric (locked and tested dead), and the cold water supply.
- Drain the old tank fully before moving it. Hot water burns: let it cool or run it through a hose to a safe drain. Water at 140 F can burn skin in seconds.
## Moving
- A full 50-gallon tank weighs over 400 pounds; even empty they're awkward and heavy. Use an appliance dolly and two people, strap it, and take stairs slowly.
## Gas connections
- Use the right fittings and an approved flexible connector, a sediment trap where required, and pipe dope or tape rated for gas.
- Leak test every joint with soap solution or a gas detector, never a flame. Bubbles mean a leak: shut off and redo it.
- If you smell gas you can't find: get out, don't operate switches, call the gas company from outside.
## Venting and carbon monoxide
- Gas water heaters and furnaces must vent outside. Atmospheric vents rise with the right slope (at least 1/4 inch per foot up) and proper clearance to combustibles. Power-vent units follow the maker's pipe rules exactly.
- After lighting it, check for draft at the draft hood (a smoke test), and test for CO when possible.
- Make sure there's enough combustion air. Don't let the homeowner box it into a small closet without vents.
## Safety parts
- Install a new temperature and pressure (T&P) relief valve and run the discharge pipe full size to within 6 inches of the floor or to an approved drain. Never cap, plug or reduce it.
- Expansion tank where required. Seismic or earthquake straps where code requires.
- Set the temperature to 120 F unless told otherwise to prevent scalds.
## Electric units
- Lock out the breaker, test dead, then disconnect. Never fill or power an electric unit dry: it burns out the elements. Fill the tank and bleed the air first.''',
    links=['co', 'loto', 'panel'],
    questions=[
        q('Before moving an old water heater:', ['Drain it fully', 'Leave it full', 'Heat it up', 'Remove the T&P only'], 0, 'Weight and scald.'),
        q('Check a new gas connection for leaks with:', ['A lighter', 'Soap solution or a gas detector', 'Your ear', 'Nothing'], 1, 'Never a flame.'),
        q('The T&P discharge pipe should end:', ['Capped', 'Within 6 inches of the floor or at an approved drain', 'In the attic', 'At the ceiling'], 1, 'Code.'),
        q('An atmospheric vent connector must:', ['Slope up toward the chimney', 'Slope down', 'Be flat', 'Go sideways into the attic'], 0, 'Draft.'),
        q('Powering an electric water heater before filling it:', ['Is fine', 'Burns out the elements', 'Heats faster', 'Is required'], 1, 'Dry fire.'),
        q('Recommended tank temperature to prevent scalds:', ['120 F', '160 F', '180 F', '90 F'], 0, 'Scald prevention.'),
        q('After lighting a gas water heater, check:', ['That it drafts properly (smoke test) and for CO', 'Only the color', 'Nothing', 'The paint'], 0, 'Venting.'),
        q('Water at 140 F can burn skin in:', ['Seconds', 'Hours', 'Never', 'A day'], 0, 'Scalds.'),
        q('A 50-gallon water heater should be moved with:', ['One person', 'An appliance dolly and two people', 'A rope', 'Rolling it'], 1, 'Heavy.'),
        q('Electric water heater wiring: before disconnecting', ['Lock out the breaker and test dead', 'Turn off the thermostat', 'Unplug the tank', 'Just cut the wire'], 0, 'Lockout.'),
    ])

new(title='Mold and water damage cleanup', category='trade', osha_ref='OSH Act General Duty Clause; 29 CFR 1926.103, 1926.59, 1926.404; OSHA mold and flood guidance',
    description='Leaks, floods and mold: electrical and structural hazards, sewage, mold removal, and PPE.',
    renew_months=12, required_for_all=False, hands_on=False,
    lesson='''## First: is it safe to go in?
- Water and electricity: shut off power at the main if you can reach it safely, or have the utility or our electrician do it. Never walk into standing water if the power might be on.
- Check for structural damage: sagging ceilings full of water, soft floors, cracked foundations.
- Gas: if you smell it, leave and call the gas company.
- Floodwater and sewage backups carry bacteria. Treat them as contaminated.
## Protect yourself
- Gloves (nitrile or rubber), boots, eye protection, and long sleeves. Wash hands before eating, drinking or smoking.
- Get a tetanus shot if it's been more than 10 years.
- Drying equipment: GFCI protection. Generators outside only (CO).
## Mold
- Mold grows within 24 to 48 hours on wet materials. Fix the water source first.
- Small areas (under about 10 square feet): wear an N95 or better, gloves and goggles. Bag moldy drywall, insulation and carpet. Clean hard surfaces with detergent and water, and dry thoroughly.
- Larger areas, or HVAC system contamination: call the office; it may need containment, negative air and a specialist.
- Don't dry brush or sand mold. Don't mix bleach with ammonia or other cleaners.
- People with asthma, allergies or weak immune systems should stay away from mold work.
## Demolition after water damage
- Cut drywall above the water line. Watch for wires and pipes. Lead and asbestos rules still apply in older homes.
- Wet materials are much heavier. Lift with help.''',
    links=['flood', 'mold', 'co'],
    questions=[
        q('Before stepping into standing water in a basement:', ['Make sure the power is off', 'Just go', 'Turn on the lights', 'Use a metal pole'], 0, 'Electrocution.'),
        q('Floodwater should be treated as:', ['Clean', 'Contaminated', 'Drinkable', 'Harmless'], 1, 'Bacteria and sewage.'),
        q('Mold can start growing on wet drywall within:', ['24 to 48 hours', '6 months', 'A year', 'Never'], 0, 'Dry fast.'),
        q('First step in mold cleanup:', ['Fix the water source', 'Paint over it', 'Sand it', 'Spray perfume'], 0, 'Moisture control.'),
        q('For a small mold area, wear at least:', ['Nothing', 'An N95, gloves and goggles', 'Sunglasses', 'A bandana'], 1, 'OSHA mold guidance.'),
        q('Dry brushing mold:', ['Is best', 'Spreads spores: don\'t do it', 'Is required', 'Is fast and safe'], 1, 'Damp cleaning.'),
        q('Generators for drying a flooded house go:', ['Inside', 'Outside, away from openings', 'In the garage', 'In the basement'], 1, 'Carbon monoxide.'),
        q('Large mold areas or moldy HVAC:', ['Handle like small areas', 'Call the office: may need containment and a specialist', 'Ignore', 'Bleach and paint'], 1, 'Bigger jobs, bigger controls.'),
        q('Who should stay away from mold work?', ['People with asthma or weak immune systems', 'Nobody', 'Only managers', 'Only tall people'], 0, 'Health risk.'),
        q('Tetanus shot if your last one was more than:', ['10 years ago', '50 years ago', 'A week ago', 'Never needed'], 0, 'Puncture wounds in debris.'),
    ])
