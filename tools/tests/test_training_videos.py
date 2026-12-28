"""Required training videos: the test stays locked until every video is watched in the app."""
import copy
import os
import sys

from playwright.sync_api import expect

from test_hr import DATA, EMP, EMPLOYEE, HR_OWNER, MY_HR, OVERDUE, TRAINING

sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'hr'))

VIDEO = 'https://www.youtube.com/watch?v=GuPdykagKMg'

# A stand-in for YouTube's player: plays a 30-second video, one second per second.
FAKE_YT = '''
window.YT = { Player: function (el, opts) {
  const self = this; let t = 0, state = -1;
  window.__ytOpts = opts;
  this.getPlayerState = () => state;
  this.getCurrentTime = () => { if (state === 1) { t = Math.min(t + 1, 30); if (t >= 30) state = 0; } return t; };
  this.getDuration = () => 30;
  this.destroy = () => {};
  setTimeout(() => { opts.events.onReady({ target: self }); state = 1; }, 0);
} };
'''


def not_watched():
    hr = copy.deepcopy(MY_HR)
    hr['trainings'][0]['videos'] = [{'id': 'GuPdykagKMg', 'duration': None, 'pieces': [], 'pct': 0, 'done': False, 'excused': False, 'unplayable': False}]
    return hr


def test_test_is_locked_until_videos_are_watched(open_app):
    # Catches: an employee being able to take the test without watching the required videos.
    app = open_app(**{**EMPLOYEE, 'rpcs': {**EMPLOYEE['rpcs'], 'my_hr': not_watched()}})
    app.open('/')
    app.page.get_by_role('button', name='Ladders and stairways').click()
    expect(app.page.locator('.videos')).to_contain_text('Watch all 1 to unlock the test. 1 to go.')
    expect(app.page.get_by_role('button', name='Take the test')).to_be_disabled()
    expect(app.page.get_by_text('Locked until you watch the last video.')).to_be_visible()
    assert 'my_test' not in app.backend.calls


def test_watching_the_video_unlocks_the_test(open_app):
    # Catches: watched pieces not being reported, or the test not unlocking when the database says the video is done.
    app = open_app(**{**EMPLOYEE, 'rpcs': {**EMPLOYEE['rpcs'], 'my_hr': not_watched(),
                                         'log_training_video': {'video_id': 'GuPdykagKMg', 'pct': 100, 'pieces': [0, 1, 2], 'done': True}}})
    app.page.add_init_script(FAKE_YT)
    app.page.clock.install()
    app.open('/')
    app.page.get_by_role('button', name='Ladders and stairways').click()
    app.page.get_by_role('button', name='Watch', exact=True).click()
    expect(app.page.locator('.vframe')).to_be_visible()
    app.page.clock.run_for(40000)
    expect(app.page.locator('.videos').get_by_text('Watched', exact=True)).to_be_visible()
    sent = app.backend.sent['log_training_video']
    assert sent['p_record'] == 'r1' and sent['p_video'] == 'GuPdykagKMg' and sent['p_duration'] == 30
    assert sent['p_pieces'] and all(0 <= p <= 2 for p in sent['p_pieces'])
    expect(app.page.get_by_role('button', name='Take the test')).to_be_enabled()


def test_office_sees_video_progress_and_can_excuse_a_stuck_video(open_app):
    # Catches: the office not seeing how many videos someone watched, or no way past a video that won't play.
    training = {**TRAINING, 'links': [{'kind': 'video', 'title': 'Ladder video', 'url': VIDEO}]}
    view = {'id': 'w1', 'record_id': OVERDUE['id'], 'sub_record_id': None, 'employee_id': EMP['id'], 'video_id': 'GuPdykagKMg',
            'completed_at': None, 'excused_by': None, 'unplayable': True, 'watched_pct': 0}
    app = open_app(**HR_OWNER, tables={**DATA, 'safety_trainings': [training], 'training_video_views': [view]})
    app.open('/hr/employee/' + EMP['id'])
    box = app.page.locator('#trainings')
    expect(box).to_contain_text('videos 0 of 1')
    app.page.once('dialog', lambda d: d.accept())
    box.get_by_role('button', name='Excuse it').click()
    for _ in range(30):
        if 'update:training_video_views' in app.backend.sent:
            break
        app.page.wait_for_timeout(100)
    assert app.backend.sent['update:training_video_views']['excused_by'].startswith('HR admin')


def test_catalog_videos_are_youtube_and_every_training_has_a_test():
    # Catches: a video link the app can't play (so it can't be required), or a training left without questions.
    import trainings
    from training_videos_check import youtube_id
    cat = trainings.merged()
    assert len(cat) >= 50
    for t in cat:
        for link in t['links']:
            if link['kind'] == 'video':
                assert youtube_id(link['url']), (t['title'], link['url'])
        if t['title'] != 'OSHA 10-hour construction card':
            assert len(t['questions']) >= 9, t['title']
