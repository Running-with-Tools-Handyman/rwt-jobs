#!/usr/bin/env python3
"""Picks the season for the checklist house's weather and copies that sheet to house-sky.svg.

Seasons go by whole months (the way most people think of them): winter is December to February, spring March to
May, summer June to August, fall September to November. The Pages deploy runs this after every build, and the
workflow also runs on the first day of March, June, September and December, so the weather changes on its own.

usage: season.py <folder holding the house-sky-*.svg files> [YYYY-MM-DD]"""
import datetime, os, shutil, sys


def season_on(day):
    return {12: 'winter', 1: 'winter', 2: 'winter', 3: 'spring', 4: 'spring', 5: 'spring',
            6: 'summer', 7: 'summer', 8: 'summer'}.get(day.month, 'fall')


if __name__ == '__main__':
    folder = sys.argv[1]
    day = datetime.date.fromisoformat(sys.argv[2]) if len(sys.argv) > 2 else datetime.date.today()
    s = season_on(day)
    shutil.copyfile(os.path.join(folder, 'house-sky-%s.svg' % s), os.path.join(folder, 'house-sky.svg'))
    print('house-sky.svg =', s)
