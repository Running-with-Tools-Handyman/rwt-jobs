"""How the form's content becomes report data. Run: python3 -m pytest tools/reports/tests/test_from_app.py -q"""
import os
import re
import sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.dirname(HERE))

import samples  # noqa: E402
from from_app import ReportError, output_names, report_from_content  # noqa: E402


def built(**changes):
    return report_from_content(samples.content(**changes))


def test_photos_are_numbered_in_note_order_with_titles_and_file_names():
    report, photos = built()
    assert [(p["n"], p["id"], p["file"], p["title"]) for p in photos] == [
        (1, "p1", "01_Back-of-house_1-of-2.jpg", "Back of house, 1 of 2"),
        (2, "p2", "02_Back-of-house_2-of-2.jpg", "Back of house, 2 of 2"),
        (3, "p3", "03_Stall-panels_1-of-2.jpg", "Stall panels, 1 of 2"),
        (4, "p4", "04_Stall-panels_2-of-2.jpg", "Stall panels, 2 of 2"),
        (5, "p5", "05_Tile-left-in-the-rain.jpg", "Tile left in the rain"),
    ]
    first = report["photos"][0]
    assert (first["n"], first["title"], first["area"], first["date"]) == (1, "Back of house, 1 of 2", "", "Dec 15, 2026")
    assert first["description"] == "Back of house cleaned up and material reorganized."
    assert [p["n"] for p in report["photos"]] == [1, 2, 3, 4, 5]


def test_untitled_photo_is_a_site_photo_and_its_note_is_the_description():
    data = samples.content()
    data["entries"][2].update(title="", description="")
    report, photos = report_from_content(data)
    assert photos[4]["title"] == "Site photo"
    assert photos[4]["file"] == "05_Photo.jpg"
    assert report["photos"][4]["description"] == "callout tile left in rain"


def test_work_completed_is_grouped_under_each_title():
    report, _ = built()
    assert report["progress"] == [
        {"area": "Back of house", "items": ["Cleaned up", "Material reorganized"]},
        {"area": "Stall panels", "items": ["Organized"]},
    ]


def test_notes_with_the_same_title_share_one_group_and_blank_lines_are_dropped():
    data = samples.content()
    data["entries"][2].update(title="Back of house", done="  Floor swept \n\n")
    report, _ = report_from_content(data)
    assert report["progress"][0] == {"area": "Back of house", "items": ["Cleaned up", "Material reorganized", "Floor swept"]}
    assert len(report["progress"]) == 2


def test_open_items_point_at_their_photos():
    report, _ = built()
    assert report["open_items"] == [{"text": "Hardware for the stall panels is missing", "photos": [3, 4]}]


def test_callout_switch_makes_a_watch_callout():
    report, _ = built()
    assert report["callouts"] == [{"title": "Tile left in the rain", "severity": "warning",
                                   "body": "Tile was left out in the rain.", "photos": [5]}]


def test_callout_without_wording_uses_the_note():
    data = samples.content()
    data["entries"][2].update(title="", description="")
    report, _ = report_from_content(data)
    assert report["callouts"][0]["title"] == "Callout"
    assert report["callouts"][0]["body"] == "callout tile left in rain"


def test_materials_ride_on_the_first_photo_of_the_note():
    report, _ = built()
    assert report["photos"][2]["materials"] == ["Hardware for the stall panels"]
    assert report["photos"][3]["materials"] == []
    assert report["materials"] == []


def test_rfis_are_numbered_and_linked_to_the_photos():
    report, _ = built()
    assert report["rfis"] == [{"id": "RFI-01", "status": "open", "subject": "Stall panels",
                               "question": "Which hinge set goes on the accessible stall?", "photos": [3, 4]}]


def test_a_note_without_photos_feeds_the_lists_only():
    data = samples.content()
    data["entries"].append({"id": "e4", "photos": [], "note": "walked the punch list", "materials": "Door closer\nStrike plate",
                            "rfi": "Is the closer owner supplied?", "callout": False, "title": "General",
                            "description": "", "done": "Punch list walked", "open": "Door closer on order"})
    report, photos = report_from_content(data)
    assert len(photos) == 5
    assert report["progress"][-1] == {"area": "General", "items": ["Punch list walked"]}
    assert report["open_items"][-1] == {"text": "Door closer on order", "photos": []}
    assert report["materials"] == [{"item": "Door closer", "area": "General"}, {"item": "Strike plate", "area": "General"}]
    assert report["rfis"][-1] == {"id": "RFI-02", "status": "open", "subject": "General",
                                  "question": "Is the closer owner supplied?", "photos": []}


def test_cover_details():
    report, _ = built()
    meta = report["meta"]
    assert meta["project"] == "Corner Cafe"
    assert meta["subtitle"] == "Suite 12 interior build-out"
    assert (meta["report_kind"], meta["report_no"], meta["date"]) == ("Site report", "SR-007", "Dec 15, 2026")
    assert (meta["prepared_by"], meta["role"]) == ("Pat Sample", "Site lead")
    assert (meta["cover_photo"], meta["cover_crop"]) == (1, [0, 0, 1, 1])
    assert meta["pdf_title"] == "Corner Cafe Site Report SR-007"
    assert report["draft"] is False
    assert report["overview"] == "Back of house was cleaned up. Two items are still open."


def test_business_name_only_when_the_switch_is_on():
    data = samples.content()
    assert "company" not in report_from_content(data, samples.BUSINESS)[0]["meta"]
    data["show_business"] = True
    assert report_from_content(data, samples.BUSINESS)[0]["meta"]["company"] == samples.BUSINESS
    assert "company" not in report_from_content(data, "")[0]["meta"]


def test_cover_follows_the_chosen_photo_and_falls_back_to_the_first():
    assert built(cover="p4")[0]["meta"]["cover_photo"] == 4
    assert built(cover="gone")[0]["meta"]["cover_photo"] == 1


def test_location_with_everything():
    report, _ = built()
    assert report["location"] == {
        "address": ["100 Example Road, Ste 12", "Sampletown, SC 29000"],
        "query": "100 Example Road, Ste 12, Sampletown, SC 29000",
        "lat": 34.9, "lng": -80.9, "place_id": "ChIJexampleplaceid"}


def test_typed_address_has_no_coordinates_or_place():
    data = samples.content()
    data["job"].update(lat=None, lng=None, place_id=None)
    location = report_from_content(data)[0]["location"]
    assert location == {"address": ["100 Example Road, Ste 12", "Sampletown, SC 29000"],
                        "query": "100 Example Road, Ste 12, Sampletown, SC 29000"}


def test_no_address_means_no_location():
    data = samples.content()
    data["job"].update(address="", town="", state="", zip="")
    assert report_from_content(data)[0]["location"] is None


def test_number_and_date_defaults():
    assert built(report_no=" ")[0]["meta"]["report_no"] == "SR-001"
    assert built(date="next Tuesday")[0]["meta"]["date"] == "next Tuesday"
    assert re.fullmatch(r"[A-Z][a-z]{2} \d{1,2}, \d{4}", built(date="")[0]["meta"]["date"])


def test_sign_off_note_counts_the_photo_files():
    assert built()[0]["signoff"]["photo_note"] == (
        "5 photo files travel with this report. Each file name starts with its photo number.")
    one, _ = report_from_content(samples.bare_content())
    assert one["signoff"]["photo_note"] == "1 photo file travels with this report. Its file name starts with its photo number."


def test_the_least_a_report_can_hold():
    report, photos = report_from_content(samples.bare_content())
    assert [p["file"] for p in photos] == ["01_Photo.jpg"]
    assert report["photos"][0]["description"] == ""
    assert (report["overview"], report["progress"], report["open_items"], report["callouts"], report["rfis"]) == ("", [], [], [], [])
    assert report["location"] is None
    assert (report["meta"]["prepared_by"], report["meta"]["role"], report["meta"]["subtitle"]) == ("", "", "")


def test_output_file_names():
    assert output_names(samples.content()) == {"pdf": "Corner Cafe - Site Report SR-007.pdf",
                                               "zip": "Corner Cafe - Photos SR-007.zip"}
    data = samples.content()
    data["job"]["name"] = 'Joe\'s Bar & Grill #2 / "East"'
    data["report_no"] = "SR/9"
    assert output_names(data)["pdf"] == "Joes Bar Grill 2 East - Site Report SR9.pdf"


@pytest.mark.parametrize("change, message", [
    (lambda d: d["job"].update(name="  "), "Add a job name before making the report."),
    (lambda d: d.update(entries=[]), "Add at least one photo before making the report."),
    (lambda d: d["entries"][0].update(photos=[{"id": f"x{i}"} for i in range(41)]),
     "A report can hold up to 40 photos. This one has 44."),
    (lambda d: d["entries"][0]["photos"][0].update(id="../p1"), "A photo in this report has a name the builder cannot use."),
])
def test_problems_the_owner_can_fix_are_named(change, message):
    data = samples.content()
    change(data)
    with pytest.raises(ReportError) as problem:
        report_from_content(data)
    assert str(problem.value) == message


@pytest.mark.parametrize("change, message", [
    (lambda d: d["job"].update(name="x" * 61), "The job name is too long (over 60 characters). Shorten it and make the report again."),
    (lambda d: d.update(overview="x" * 801), "The overview is too long (over 800 characters). Shorten it and make the report again."),
    (lambda d: d["entries"][1].update(description="x" * 801),
     "A description is too long (over 800 characters). Shorten it and make the report again."),
    (lambda d: d["entries"][0].update(materials="x" * 401),
     "A materials box is too long (over 400 characters). Shorten it and make the report again."),
])
def test_text_over_a_limit_is_named_for_the_owner(change, message):
    data = samples.content()
    change(data)
    with pytest.raises(ReportError) as problem:
        report_from_content(data)
    assert str(problem.value) == message


def test_text_at_a_limit_is_fine():
    data = samples.content()
    data["job"]["name"] = "x" * 60
    data["entries"][0].update(note="y" * 800, description="z" * 800)
    assert report_from_content(data)[0]["meta"]["project"] == "x" * 60
