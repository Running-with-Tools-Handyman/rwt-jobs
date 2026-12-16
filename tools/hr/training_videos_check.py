"""Same YouTube-id rule as src/training_videos.jsx and training_video_ids() in the database."""
import re

YT_ID = re.compile(r'(?:youtube(?:-nocookie)?\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})')


def youtube_id(url):
    m = YT_ID.search(url or '')
    return m.group(1) if m else None
