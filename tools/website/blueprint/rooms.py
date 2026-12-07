#!/usr/bin/env python3
"""The rooms of the checklist house and what each one shows. All wording is taken from the live checklist pages,
so if a checklist changes, change it here too and rebuild (see README.md)."""
SITE = 'https://runningwithtoolshandyman.com/'
QUOTE = 'https://running-with-tools-handyman.github.io/rwt-jobs/#/quote'
U = {
    'kitchen': SITE + 'keeping-up-with-the-kitchen-maintenance-checklist/',
    'bathroom': SITE + 'keeping-up-with-the-bathroom-maintenance-checklist/',
    'laundry': SITE + 'keeping-up-with-the-laundry-room/',
    'outside': SITE + 'outside-and-yard-maintenance-checklist/',
    'safety': SITE + 'home-safety-checklist/',
    'hub': SITE + 'the-ultimate-home-maintenance-checklist-a-comprehensive-guide-to-keeping-your-home-in-top-shape/',
}
# key, label on the drawing, panel title, link text, link, three checks (title, why, when). All wording is from the live checklist pages.
ROOMS = [
    ('roof', 'Roof', 'Roof & gutters', 'See all 17 outside & yard checks', U['outside'], [
        ('Clean the gutters and downspouts', 'Overflowing gutters soak the foundation and rot the fascia.', 'Spring & fall'),
        ('Check the roof from the ground', 'Use binoculars to look for missing or lifted shingles and damaged flashing.', 'Yearly'),
        ('Trim branches away from the house', 'Keep plants about a foot off the siding and branches off the roof.', 'Summer')]),
    ('attic', 'Attic', 'Attic, heating & air', 'See the whole-house calendar', U['hub'], [
        ('Change the HVAC air filter', 'More often if you have pets or allergies. A clogged filter strains the system.', 'Every 3 months'),
        ('Have the AC serviced before the heat', 'Clear plants away from the outside unit too.', 'Spring'),
        ('Have the heating system checked', 'Do it before the first cold snap.', 'Fall')]),
    ('bedroom', 'Bedroom', 'Bedrooms & halls', 'See all 12 home safety checks', U['safety'], [
        ('Test smoke alarms', 'There should be one in every bedroom, outside each sleeping area and on every level.', 'Monthly'),
        ('Test carbon monoxide alarms', 'You need them if you have gas appliances, a fireplace or an attached garage.', 'Monthly'),
        ('Look at cords and outlets', 'Watch for frayed cords, overloaded power strips and outlets that are warm or loose.', 'Every 3 months')]),
    ('bathroom', 'Bath', 'Bathroom', 'See all 11 bathroom checks', U['bathroom'], [
        ('Listen for a running toilet', 'A toilet that refills on its own is wasting water and running up your bill.', 'Monthly'),
        ('Check the caulk around the tub, shower and sink', 'Cracked or peeling caulk lets water behind the tile and into the wall.', 'Every 3 months'),
        ('Clean the exhaust fan cover', 'A dusty fan moves less air, so moisture hangs around longer.', 'Every 3 months')]),
    ('kitchen', 'Kitchen', 'Kitchen', 'See all 13 kitchen checks', U['kitchen'], [
        ('Look under the sink', 'Check for drips, damp cabinet floor or swelling wood.', 'Monthly'),
        ('Clean the dishwasher filter', 'A clogged filter means dirty dishes and a smelly machine.', 'Monthly'),
        ('Clean or soak the range hood filter', 'Grease buildup is a fire risk and makes the fan weak.', 'Monthly')]),
    ('laundry', 'Laundry', 'Laundry room', 'See all 9 laundry checks', U['laundry'], [
        ('Check behind the washer', 'Look for drips at the hose connections and the drain.', 'Monthly'),
        ('Clean the full dryer vent duct', "Lint builds up where you can't see it. This is a leading cause of house fires.", 'Yearly'),
        ('Inspect the washer hoses', 'Look for bulges, cracks or rust at the ends.', 'Yearly')]),
    ('garage', 'Garage', 'Garage', 'See all 12 home safety checks', U['safety'], [
        ("Test the garage door's auto-reverse", 'Lay a piece of wood flat under the door and close it. The door should reverse when it touches the wood.', 'Monthly'),
        ('Test the water heater relief valve', 'This valve keeps the tank from building up too much pressure.', 'Yearly'),
        ('Know your shutoffs', 'Make sure everyone in the house knows where the main water shutoff and the electrical panel are.', 'Yearly')]),
    ('crawl', 'Crawlspace', 'Crawlspace', 'See all 17 outside & yard checks', U['outside'], [
        ('Check the crawlspace', 'Look for standing water, damp insulation or a musty smell.', 'Spring'),
        ('Look for termite signs', "Mud tubes on the foundation or swarms of winged insects in spring mean it's time to call a pest company.", 'Spring'),
        ('Insulate exposed pipes', 'Especially in the crawlspace and garage.', 'Winter')]),
    ('deck', 'Deck', 'Deck & yard', 'See all 17 outside & yard checks', U['outside'], [
        ('Check the deck', 'Look for loose boards, popped nails, soft spots and wobbly railings.', 'Spring'),
        ('Seal the deck if water soaks in', "Sprinkle water on the deck. If it soaks in instead of beading up, it's time to re-seal.", 'Fall'),
        ('Keep the AC unit clear', 'Clear about 2 feet around the outside unit so it can breathe.', 'Summer')]),
]
OPEN = 'kitchen'
