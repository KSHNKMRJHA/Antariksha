#!/usr/bin/env python3
"""Makes the examples that teach Tara to choose: from the entries and buttons shown to her, or none of them.

    python tools/tara_train/make_orders.py --out orders.jsonl

Every example is built with the program's own code (engine/tara_ask.py, tara_hands.py), so the model learns exactly the
form that it meets in the Studio. studio.json holds the catalogue and the windows as the page sends them. A third of the
entries are invented or have other names, so that she learns to read the list and not to know it by heart. Some windows
are left out on purpose (TEST_WINDOWS): with these the trained model is tested.
"""
import argparse
import json
import random
import re
import sys
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "engine"))
import tara  # noqa: E402
import tara_ask  # noqa: E402
import tara_find  # noqa: E402
import tara_hands  # noqa: E402

HERE = Path(__file__).parent
R = random.Random(27)
TEST = False
TEST_WINDOWS = {"act:ground", "win:maps", "act:cosmos", "win:rise", "act:models"}
TODAY = [date(2026, 12, 27) + timedelta(days=n) for n in range(0, 900, 7)]

# ── ways to say it; {n} English name, {h} Hindi in Latin letters, {d} Devanagari ─
ON = ["show {n}", "show me the {n}", "turn on {n}", "turn on the {n}", "{n} on", "switch on the {n}", "I want to see {n}", "enable {n}", "put the {n} back on", "let me see {n}", "can you turn {n} on", "{n} chalu karo", "{n} dikhao", "{n} on kar do"]
OFF = ["hide {n}", "hide the {n}", "turn off {n}", "turn off the {n}", "{n} off", "remove the {n}", "I don't want to see {n}", "get rid of the {n}", "switch {n} off", "no {n} please", "take away the {n}", "{n} hatao", "{n} band karo", "{n} off kar do"]
ON_H, OFF_H = ["{h} dikhao", "{h} chalu karo", "{h} on karo", "{h} laga do", "{h} wapas lao", "mujhe {h} dekhna hai"], ["{h} hatao", "{h} band karo", "{h} chhupa do", "{h} off kar do", "{h} hata do", "{h} nahi chahiye"]
ON_D, OFF_D = ["{d} दिखाओ", "{d} चालू करो", "{d} वापस लाओ"], ["{d} हटाओ", "{d} बंद करो", "{d} छुपा दो", "{d} हटा दो"]
UP = ["more {n}", "{n} up", "increase {n}", "make {n} higher", "raise the {n}", "{n} thoda badhao", "{h} badhao", "{h} zyada karo", "{h} thoda aur", "{d} बढ़ाओ", "turn up {n}", "a bit more {n}"]
DOWN = ["less {n}", "{n} down", "decrease {n}", "make {n} lower", "reduce the {n}", "{n} kam karo", "{h} kam karo", "{h} thoda ghatao", "{d} कम करो", "turn down {n}", "a little less {n}"]
PART = ["{n} to {p} percent", "set {n} to {p}%", "{n} at {p} percent", "{h} {p} percent karo", "{h} ko {p} pratishat kar do", "{d} {p} प्रतिशत करो"]
PICK = ["set {n} to {w}", "{n}: {w}", "change {n} to {w}", "I want {w} for {n}", "{n} {w} please", "{h} {w} karo", "{h} ko {w} kar do", "{d} {w} करो", "switch {n} to {w}", "make {n} {w}"]
OPEN = ["open {n}", "open the {n}", "show me {n}", "go to {n}", "take me to {n}", "I want to see {n}", "can you open {n}", "{n} please", "bring up {n}", "{n} kholo", "{n} dikhao"]
OPEN_H, OPEN_D = ["{h} kholo", "{h} dikhao", "{h} khol do", "mujhe {h} dekhna hai", "{h} par jao"], ["{d} खोलो", "{d} दिखाओ", "{d} खोल दो"]
SHUT = ["close {n}", "close the {n} window", "shut {n}", "I'm done with {n}, close it", "{n} band karo", "{h} band kar do", "{d} बंद करो"]
SHUT_ANY = ["close this", "close this window", "close the window", "close it", "close the menu", "shut this", "ise band karo", "yeh band kar do", "window band karo", "close that thing", "go back, close this", "इसे बंद करो", "यह हटाओ", "isko hata do", "close the card", "enough of this window", "please close what is open"]
PRESS = ["press {n}", "click {n}", "{n}", "use {n}", "tap on {n}", "{n} please", "select {n}", "{n} dabao", "press the button {n}", "I want {n}", "{n} par click karo", "choose {n}"]
TYPE = ["search for {x} here", "find {x} in this list", "type {x}", "look for {x}", "{x} khojo", "yahan {x} dhundho", "search {x}", "{x} खोजो"]
GO = ["go to {n}", "fly to {n}", "take me to {n}", "show me {n}", "I want to see {n}", "let's visit {n}", "bring me to {n}", "can you go to {n}", "{n} dikhao", "{n} par chalo", "{n} pe le chalo", "mujhe {n} dekhna hai", "open {n}", "move to {n}", "jump to {n}", "{n} ke paas jao"]
GO_D = ["{d} दिखाओ", "{d} पर चलो", "मुझे {d} देखना है", "{d} पर ले चलो"]
SEE = ["show me {n}", "show {n} on {w}", "take me to {n} on {w}", "where is {n} on {w}, show me", "fly to {n}", "I want to see {n} on {w}", "{n} dikhao", "{w} par {n} dikhao", "go to {n}", "open {n} on {w}"]
ASK = ["how big is {n}", "how far is {n}", "how far away is {n} from Earth", "what is {n}", "tell me about {n}", "why is {n} famous", "how old is {n}", "who discovered {n}", "how hot is {n}", "is there water on {n}", "could people live on {n}", "what would happen if I stood on {n}", "how long would it take to walk around {n}",
       "what is {n} made of", "give me an interesting fact about {n}", "is {n} bigger than Earth", "how much does {n} weigh", "when was {n} found", "{n} kya hai", "{n} kitna bada hai", "{n} kitni door hai", "{n} ke baare mein batao", "{n} ka tapman kitna hai", "kya {n} par paani hai", "{n} par ek din kitna lamba hota hai", "{n} kisne khoja tha", "does {n} have an atmosphere", "what can I see on {n}", "why should I visit {n}"]
ASK_D = ["{d} कितना बड़ा है", "{d} के बारे में बताओ", "{d} कितनी दूर है", "क्या {d} पर पानी है", "{d} पर मेरा वज़न कितना होगा"]
ASK_ENTRY = ["what is {n}", "what does {n} mean", "why is {n} there", "what is {n} good for", "explain {n} to me", "how does {n} work", "{n} kya hota hai", "{n} ka matlab kya hai", "tell me about {n}", "who made {n}"]
ASK_ANY = """why is the sky blue|how do rockets work|what is a black hole|how many moons does Saturn have|what is 17 times 23|who was the first Indian in space|how long does light take from the Sun|what causes tides|why do stars twinkle|what is dark matter
how old is the universe|which planet is the hottest|what is the capital of Japan|who wrote Hamlet|how do I cook rice|what is photosynthesis|how many seconds are in a day|if I cycle to the Moon how long will it take|what would I weigh on Mars|what is an eclipse
when is the next eclipse|when does the Moon rise today|is there an aurora tonight|which asteroid passes us next|what tithi is it today|what day is it today|who is the head of ISRO|what is the latest news from space|did Chandrayaan 3 find water|how many satellites does India have
suraj kitna garam hai|chand par kaun kaun gaya hai|grahan kab lagega|tara kyun timtimate hain|sabse bada grah kaunsa hai|black hole ke andar kya hota hai|prithvi kitni purani hai|aaj chand kab niklega|space mein awaz kyun nahi hoti|ek prakash varsh kitna hota hai
आसमान नीला क्यों है|सबसे गरम ग्रह कौन सा है|चाँद पर कौन गया था|ब्लैक होल क्या होता है|एक साल में कितने सेकंड होते हैं|सूरज कब खत्म होगा|आज कौन सी तिथि है|write a line of python that prints my name|what is the difference between a comet and an asteroid|why did Pluto stop being a planet
what do I see here|what does this window show|what is on my screen|explain this window|what are these lines|yeh kya dikh raha hai|is window mein kya hai|यह क्या दिख रहा है|which one of these is the biggest|what does the first one mean""".replace("\n", "|").split("|")
CHAT = """hello|hi Tara|good morning|how are you|thank you|thanks a lot|great job|you are amazing|I love space|ok|okay|hmm|so|that's nice|wow|I am bored|you are wrong|that is not what I asked|you are not listening to me|please listen when I speak|don't talk so much|let me finish first|when I interrupt you, stop and think again
why did you open that, I only asked a question|you misunderstood me|cricket score batao|aaj ka mausam kaisa hai|sing a song for me|tell me a joke|order a pizza|send an email to my friend|call my mother|play a movie on netflix|open youtube|open my email|open the calculator app|set an alarm for six|delete all files on this PC|turn off the computer|switch on the lights in my room
buy a ticket to Delhi|what is my password|namaste|kaise ho|dhanyavaad|bahut badhiya|tum galat ho|meri baat suno|kuch bhi|chalo theek hai|नमस्ते|धन्यवाद|तुम कैसी हो|बहुत अच्छा|मेरी बात सुनो|this is what I want|so that's|the|and then|I was talking to my brother|not you, Tara|are you there|can you hear me|who are you|what is your name""".replace("\n", "|").split("|")
CALL_END = ["end the call", "bye Tara", "hang up", "ok bye bye", "goodbye", "that's all, end this call", "call band karo", "phone rakh do", "alvida", "cut the call", "talk to you later", "कॉल बंद करो", "अलविदा", "disconnect the call"]
SAY_YES = ["yes", "yes please", "yeah", "sure", "ok do it", "please do", "go ahead", "yes, show me", "haan", "haan dikhao", "ji haan", "kar do", "हाँ", "हाँ दिखाओ", "yes yes", "ok"]
OFFER = ["Would you like to see {n}?", "Shall I open {n} for you?", "I can show you {n}. Do you want that?", "There is a window for that, {n}. Shall I open it?", "Kya main {n} kholun?"]
THERE = ["take me there", "can you take me to their place", "show me that place", "go there", "show it to me", "I want to see it", "wahan le chalo", "wahan chalo", "mujhe woh jagah dikhao", "वहाँ ले चलो", "fly there please"]
SPOT = ["{n} on {w} is one of the most famous places there.", "That is {n}, on {w}.", "The one you mean is {n} on {w}. It is well worth a look.", "Scientists named it {n}. It lies on {w}."]
ABOUT = ["{n} is a wonderful place to look at.", "That would be {n}, seen from Earth for centuries.", "The answer is {n}. It surprises most people."]
TIME = {"stop": ["stop the time", "freeze the clock", "pause time", "samay roko", "time rok do", "समय रोको", "stop the clock"], "real time": ["back to real time", "show the real time", "normal speed of time", "abhi ka samay dikhao", "time normal karo", "वापस असली समय"],
        "1 minute a second": ["run time at 60x", "sixty times faster", "one minute every second", "make time a bit faster, 60 x"], "10 minutes a second": ["600x", "speed six hundred x", "make time forward, speed six hundred X", "ten minutes per second"],
        "1 hour a second": ["3600x", "one hour a second", "ek second mein ek ghanta", "run an hour each second"], "6 hours a second": ["six hours per second", "6 hours a second please"], "1 day a second": ["let time run forward", "one day a second", "time aage chalao", "ek din har second", "समय आगे चलाओ", "speed up time"],
        "1 week a second": ["a week every second", "one week per second", "ek hafta har second"], "1 month a second": ["a month a second", "ek mahina har second", "one month per second"], "1 year a second": ["one year per second", "very fast, a year each second", "ek saal har second"],
        "1 day back a second": ["run time backwards", "time ulta chalao", "go back in time slowly, a day each second", "समय उल्टा चलाओ"], "1 year back a second": ["backwards a year a second", "ek saal piche har second"]}
ZOOM = {"in": ["zoom in", "closer", "go closer", "ok zoom in", "a bit nearer", "paas jao", "aur paas", "zoom karo", "पास जाओ", "come closer to it"], "out": ["zoom out", "farther away", "go back a little", "door jao", "thoda peeche", "दूर जाओ", "I am too close"], "whole": ["show all of it", "show the whole thing", "zoom all the way out", "poora dikhao", "पूरा दिखाओ"]}
NOTES = {"on": ["play the notes of the moons", "let the moons play their music", "chandron ka sangeet bajao", "play the moon notes", "moon notes on"], "off": ["stop the moon notes", "moons should be quiet", "chandron ka sangeet band karo", "moon notes off"]}
TABLE = {("planets", ""): ["list all the planets and their details", "give me a table of the planets", "all planets with data", "sabhi grahon ki list", "grahon ki jaankari ki soochi", "सभी ग्रहों की सूची", "list down all the planets", "compare all eight planets in a list"],
         ("dwarf planets", ""): ["list the dwarf planets", "table of dwarf planets", "sabhi baune grah", "सभी बौने ग्रह की सूची"], ("moons", "Jupiter"): ["list the moons of Jupiter with their size", "brihaspati ke chand ki list", "table of Jupiter's moons"],
         ("moons", "Saturn"): ["list Saturn's moons and their data", "shani ke chandrama ki soochi", "शनि के चंद्रमाओं की सूची"], ("moons", "Uranus"): ["table of the moons of Uranus", "list all moons of Uranus"], ("moons", "Mars"): ["list the moons of Mars with data", "mangal ke chand ki list"], ("moons", "Neptune"): ["neptune moons as a table"], ("moons", "Pluto"): ["list Pluto's moons"]}
LANDS = ["India", "United States", "Russia", "China", "Japan", "Germany", "France", "United Kingdom", "Brazil", "Italy", "South Korea", "Israel"]
USE = {"navigation": ["navigation satellites of {c}", "{c} ke navigation satellite", "GPS type satellites from {c}"], "weather": ["weather satellites of {c}", "{c} ke mausam satellite"], "communication": ["communication satellites from {c}", "{c} ke sanchar upgrah"],
       "earth_pictures": ["satellites of {c} that take pictures of Earth", "{c} photo satellites"], "science": ["science satellites of {c}", "{c} research satellites"], "any": ["all satellites of {c}", "show satellites from {c}", "{c} ke satellite dikhao", "{c} ke sabhi upgrah"]}
TOUR = [("volcanoes", "worlds with volcanoes"), ("icy worlds", "icy worlds"), ("black holes", "black holes"), ("the outer planets", "outer planets"), ("moons of Jupiter", "moons of Jupiter"), ("nebulae", "beautiful nebulae"), ("places where life could be", "places where life could exist"), ("the biggest stars", "largest stars"),
        ("storms", "storms and wild weather"), ("the inner planets", "inner planets"), ("rings", "worlds with rings"), ("dwarf planets", "dwarf planets"), ("galaxies near us", "nearby galaxies"), ("dead stars", "white dwarfs, neutron stars and black holes"), ("tonight's sky", "tonight's sky")]
TOUR_SAY = ["give me a tour of {t}", "plan an exploration of {t}", "I want to explore {t}", "make a journey through {t}", "{t} ki sair karao", "{t} ka tour banao", "guide me through {t}", "plan a trip to see {t}"]
WAY = [(["Earth", "Mars"], ["plan a flight to Mars", "how do I fly from Earth to Mars, plan it", "mangal tak ka raasta banao", "launch plan for Mars", "मंगल तक उड़ान की योजना बनाओ"]), (["Earth", "Venus"], ["plan a flight to Venus", "path from Earth to Venus", "shukra tak ka safar plan karo"]),
       (["Earth", "Jupiter", "Saturn"], ["route from Earth to Saturn via Jupiter", "plan a flight to Jupiter and then Saturn"]), (["Mars", "Jupiter"], ["path from Mars to Jupiter", "mangal se brihaspati ka raasta"]), (["Earth", "Venus", "Mercury"], ["fly to Mercury past Venus, plan the route"]), (["Earth", "Neptune"], ["launch date for a flight to Neptune", "plan the trajectory to Neptune"]),
       (["Earth", "Jupiter"], ["when could we launch to Jupiter", "flight path to Jupiter"]), (["Venus", "Earth"], ["plan the way back from Venus to Earth"])]
WAY_FAST = [(["Earth", "Mars"], ["the fastest way to Mars", "quickest flight to Mars", "mangal tak sabse tez raasta"]), (["Earth", "Saturn"], ["fastest path from Earth to Saturn", "get to Saturn as quickly as possible, plan it"]), (["Earth", "Jupiter"], ["fast route to Jupiter", "jaldi se jaldi brihaspati pahunchne ka plan"])]
MEANT = [("the red planet", "Mars"), ("the largest planet", "Jupiter"), ("the planet with the big rings", "Saturn"), ("the hottest planet", "Venus"), ("the planet closest to the Sun", "Mercury"), ("the moon with methane lakes", "Titan"), ("the most volcanic moon", "Io"), ("Pluto's big moon", "Charon"), ("the nearest star to the Sun", "Proxima Centauri"),
         ("our star", "Sun"), ("the brightest star in the night sky", "Sirius"), ("the pole star", "Polaris"), ("the big neighbour galaxy", "Andromeda Galaxy"), ("the largest moon in the solar system", "Ganymede"), ("lal grah", "Mars"), ("sabse bada grah", "Jupiter"), ("dhruv tara", "Polaris"), ("the moon that sprays water into space", "Enceladus"), ("the blue planet far out", "Neptune"), ("the planet that lies on its side", "Uranus"), ("the largest asteroid", "Ceres")]
JOIN = [", then ", " and then ", ". Then ", ", after that ", " and ", ". Now ", " phir ", " aur phir ", ", फिर "]
WAIT = [(", then after {s} seconds ", 0), (", wait {s} seconds, then ", 0), (". Then, {s} seconds later, ", 0), (" aur {s} second baad ", 0)]
# invented entries: name, what it does, wishes that mean on / off without the name
NEW_SWITCH = [("Comet tails", "Dust and gas behind comets", ["let me see what comets drag behind them"], ["comets without the dust behind them"]), ("Heat view", "Colours by temperature", ["colour everything by temperature"], ["stop colouring by temperature"]), ("Radio towers", "Ground stations of the world", ["where are the ground stations, mark them"], ["remove the ground stations"]),
              ("Gravity wells", "Space bent by mass", ["show how mass bends space"], ["no more bent space"]), ("Magnetic fields", "Lines around planets", ["draw the magnetic lines around the planets"], ["take away the magnetic lines"]), ("City lights", "Lights at night", ["show the lights of cities at night"], ["dark cities please"]), ("Winds", "Moving air as streaks", ["how does the air move, show it"], ["hide the moving air"]),
              ("Dust rings", "Thin rings of dust", ["the faint dusty rings too"], ["without the faint dusty rings"]), ("Sound of keys", "A click at each press", ["make a click when I press something"], ["no clicking noise when I press"]), ("Big pointer", "A larger mouse pointer", ["the mouse pointer is too small"], ["the mouse pointer is too large now"]), ("Time stamps", "The hour under each picture", ["write the hour under the pictures"], ["no hours under the pictures"]),
              ("Launch sites", "Rocket bases on the globe", ["where do rockets start, mark it"], ["remove the rocket bases"]), ("Snow line", "Where ice can last", ["show where ice can survive"], ["hide the border of ice"]), ("Tide bulge", "Water pulled by the Moon", ["show how the Moon pulls the sea"], ["stop showing the pulled sea"]), ("Auto focus", "Sharp on what I pick", ["keep what I pick sharp"], ["don't sharpen by yourself"]), ("Old maps", "Hand drawn charts", ["show the charts drawn by hand"], ["away with the hand drawn charts"])]
NEW_SLIDER = [("Star size", "How large stars are drawn"), ("Fog", "Haze far away"), ("Echo", "Echo in the sounds"), ("Mouse speed", "How fast the view turns"), ("Shadow depth", "How dark shadows are"), ("Line width", "How thick lines are"), ("Night glow", "Light of the night side"), ("Warmth", "Warmer or cooler colours")]
NEW_CHOICE = [("Map kind", ["Relief", "Photo", "Minerals"]), ("Units", ["Kilometres", "Miles", "Astronomical units"]), ("Clock style", ["24 hours", "12 hours"]), ("Calendar", ["Gregorian", "Vikram Samvat", "Shaka"]), ("Trail length", ["Short", "Medium", "Long"]), ("Pointer shape", ["Arrow", "Cross", "Ring"]), ("Mood of the music", ["Calm", "Bright", "Deep"])]
NEW_WINDOW = [("Rocket builder", "Put stages together and launch", ["I want to build my own rocket"]), ("Quiz night", "Questions for two players", ["we want to play a quiz against each other"]), ("Star diary", "Your own notes with dates", ["I want to write down what I saw tonight"]), ("Meteorite collection", "Stones that fell to Earth", ["show me stones that fell from the sky"]), ("Launch calendar", "Rocket launches of the next months", ["which rockets start next month, open it"]),
              ("Black hole lab", "Change mass and spin", ["let me play with the mass of a black hole"]), ("Telescope planner", "What your telescope can see", ["what can my telescope see, open the planner"]), ("Moon base", "Design a base at the south pole", ["I want to design a base on the Moon"]), ("Sky stories", "Tales of the constellations from India and Greece", ["read me old tales about the stars"]), ("Space food", "What astronauts eat", ["show what astronauts eat"]),
              ("Tide tables", "High and low water of your coast", ["when is high water at my coast, open it"]), ("Colour lab", "Mix your own theme", ["let me mix my own colours"]), ("Night walk", "The sky as if you stood outside", ["I want to feel like standing outside at night"]), ("Signal decoder", "Listen to and read satellite signals", ["read the signals of a satellite"]), ("Size ladder", "From an atom to the universe", ["compare the smallest and the largest things"])]
NEW_FRONT = [("Rocket builder", [("Add a stage", ""), ("Remove a stage", ""), ("Fuel", "sel", ["Methane", "Hydrogen", "Kerosene"]), ("Thrust", "sl"), ("Launch", ""), ("Name of the rocket", "text"), ("Boosters", "sw")]), ("Quiz night", [("Start", ""), ("Next question", ""), ("Two players", "sw"), ("Topic", "sel", ["Moons", "Stars", "India in space"]), ("Show the answer", "")]),
             ("Launch calendar", [("Only ISRO", "sw"), ("Next month", ""), ("Month before", ""), ("Search rockets", "text"), ("Remind me", "sw"), ("As a list", "")]), ("Telescope planner", [("Aperture", "sl"), ("Eyepiece", "sel", ["10 mm", "25 mm", "40 mm"]), ("Find what is up now", ""), ("Search an object", "text"), ("Save this plan", "")]),
             ("Sky stories", [("Play", ""), ("Pause", ""), ("Next story", ""), ("From India", "sw"), ("From Greece", "sw"), ("Language", "sel", ["English", "Hindi", "Tamil"])]), ("Moon base", [("Add a dome", ""), ("Solar panels", "sw"), ("Ice mine", "sw"), ("Undo", ""), ("Take a picture", ""), ("Crew", "sl")])]
FIND_WORDS = ["Vikram", "Tycho", "Apollo 11", "Orion", "Titan", "Hubble", "India", "Halley", "Olympus", "Cartosat", "Rohini", "Lyra", "Europa", "Kalpana", "water", "ISRO"]
PRE = ["Tara, ", "tara ", "ok ", "okay, ", "so, ", "please ", "hey Tara, ", "Tara please ", "can you ", "now ", "uh, ", "Targa, ", "zara ", "acha ", "okay okay, "]
POST = [" please", " now", " for me", " Tara", " na", " jaldi", " quickly", " thank you"]


def dress(t: str) -> str:
    """As people speak: a word before or after it, a capital letter and a full stop, or none."""
    if R.random() < .3 and not re.match(r"[\u0900-\u097f]", t):
        t = R.choice(PRE) + t
    elif R.random() < .1:
        t += R.choice(POST)
    if R.random() < .45:
        t = t[0].upper() + t[1:] + R.choice([".", ".", "", "!"])
    return t


VAGUE = {"Size", "Style", "Speed", "Music", "How many", "Tone", "Pace", "Glass", "Colour", "Quality", "Keys", "Voice", "Effects"}


def called(key: str) -> str:
    """"Size" alone says nothing, so its section goes with it."""
    e = tara_hands._known[key]
    part = str(e.get("w") or "").split(", ")[-1].lower()
    return f"{part} {e['n'].lower()}" if e["n"] in VAGUE and part and part != e["n"].lower() else lower(e["n"])


def lower(name: str) -> str:
    """"Constellations: names" is said as "constellations names" or "names of constellations"."""
    head, _, tail = name.partition(": ")
    if tail:
        return R.choice([f"{head} {tail}", f"{tail} of the {head}", f"{head}, {tail}"]).lower()
    return name if R.random() < .5 or re.search(r"[A-Z].*[A-Z]", name) else name[0].lower() + name[1:]


def step(action, target="", value="", after=0):
    return {"action": action, "target": target, "value": value} | ({"after": after} if after else {})


class Shown(tara_hands.Reach):
    """The list for one example. ``must`` are entries that have to be on it, ``lost`` one that must not."""

    def __init__(self, text, screen=None, must=(), lost=(), more=()):
        super().__init__(text, screen)
        keys = [k for k in self.catalogue.values() if k not in lost]
        keys = [*keys[:-5], *keys[-5:]] if more == () else [*more, *keys[:max(2, 13 - len(more))], *keys[-5:]]
        for k in must:
            if k not in keys:
                keys.insert(R.randrange(0, len(keys)), k)
        wanted = {tara_hands._known[k]["n"].lower() for k in must} | {tara_hands._known[k]["n"].lower() for k in more[:1]}
        keys = [k for k in dict.fromkeys(keys) if k in must or k in more[:1] or tara_hands._known[k]["n"].lower() not in wanted]      # no second entry of the same name
        if R.random() < .5 or more:
            R.shuffle(keys)
        self.catalogue = {f"c{n}": k for n, k in enumerate(keys, 1)}
        now = (screen or {}).get("now") or NOW
        self.now = {k: now.get(k[4:], _any_state(k)) for k in keys if k.startswith("opt:")}
        self.mark = {k: m for m, k in self.catalogue.items()}


def _any_state(key):
    e = tara_hands._known[key]
    return R.random() < .5 if e.get("t") == "sw" else round(R.uniform(e.get("lo") or 0, e.get("hi") or 1), 2) if e.get("t") == "sl" else (e.get("o") or [[None]])[0][0]


OUT = []


def add(kind, text, reach, *steps, before="", hints=True):
    today = R.choice(TODAY)
    user = text + (f"\n(before that Tara said: {before})" if before else "") + (tara_ask._hints(f"{text} {before}") if hints else "") + reach.told()
    if not all(_allowed(s, reach) for s in steps):
        raise ValueError(f"{text} {steps}")
    OUT.append({"kind": kind, "text": text, "messages": [{"role": "system", "content": tara_ask._orders_short(today)}, {"role": "user", "content": user},
                                                       {"role": "assistant", "content": json.dumps({"steps": list(steps)}, ensure_ascii=False)}]})


def _allowed(s, reach):
    if s["action"] in ("set", "open", "close") and s["target"]:
        return s["target"] in reach.catalogue
    return s["target"] in reach.buttons if s["action"] == "press" else True


# ── one order for an entry of the catalogue ───────────────────────────────
def names_of(key):
    all_ = NAMES.get(key, [])
    return [n for n in all_ if not re.search("[\u0900-\u097f]", n)], [n for n in all_ if re.search("[\u0900-\u097f]", n)]


def phrase(key, en, hi=(), de=(), **more):
    h, d = names_of(key)
    forms = [*en, *(f for f in hi if h), *(f for f in de if d)]
    f = R.choice([x for x in forms if ("{h}" not in x or h) and ("{d}" not in x or d)])
    return f.format(n=called(key), h=R.choice(h) if h else "", d=R.choice(d) if d else "", **more)


def order_for(key):
    """A sentence for this entry and its action and value."""
    e = tara_hands._known[key]
    kind = e.get("t") if key.startswith("opt:") else None
    if kind == "sw":
        on = R.random() < .5
        return phrase(key, ON if on else OFF, ON_H * 2 if on else OFF_H * 2, ON_D if on else OFF_D), "set", "on" if on else "off"
    if kind == "sl":
        x = R.random()
        if x < .7:
            return phrase(key, UP if x < .35 else DOWN), "set", "up" if x < .35 else "down"
        p = R.choice([20, 30, 40, 50, 60, 70, 80, 100])
        return phrase(key, PART, p=p), "set", f"{p}%"
    if kind == "num":
        v = str(R.choice([12.97, 28.61, 19.08, 51.5, 77.2, 72.88]))
        return phrase(key, ["set {n} to {v}", "{n} {v}", "{h} {v} karo"], v=v), "set", v
    if e.get("o"):
        _, w = R.choice(e["o"])
        said = re.sub(r"\s*\(.*?\)", "", str(w)).split(",")[0]
        return phrase(key, PICK, w=said), "set", str(w)
    return phrase(key, OPEN, OPEN_H, OPEN_D), "open", ""


def catalogue_orders(many):
    keys = list(tara_hands._known)
    for i in range(many):
        key = keys[i % len(keys)]
        text, action, value = order_for(key)
        if key == "btn:exit":
            text = R.choice(["close this application", "close the program", "exit Antariksha", "quit the app", "program band karo", "प्रोग्राम बंद करो", "save and close the studio"])
        reach = Shown(text, _screen(), must=[key])
        add("order", dress(text), reach, step(action, reach.mark[key], value))
    for i in range(many // 8):
        key = R.choice([k for k in keys if not k.startswith("opt:") and k != "btn:exit"])
        text = phrase(key, SHUT)
        reach = Shown(text, _screen(), must=[key])
        add("close", dress(text), reach, step("close", reach.mark[key]))
    for i in range(many // 14):
        text = R.choice(SHUT_ANY)
        add("close", dress(text), Shown(text, _screen(.8)), step("close"))
    for i in range(many // 10):                       # several options, all on or all off
        some = R.sample([k for k in keys if tara_hands._known[k].get("t") == "sw"], R.choice([2, 2, 3, 4]))
        on = R.random() < .4
        words = [called(k) for k in some]
        text = R.choice(["show {l}", "turn on {l}", "{l} dikhao"] if on else ["hide {l}", "turn off {l}", "remove {l}", "{l} hatao", "turn off all of these: {l}"]).format(l=", ".join(words[:-1]) + R.choice([" and ", " aur "]) + words[-1])
        reach = Shown(text, _screen(), must=some)
        add("many", dress(text), reach, step("set_many", [reach.mark[k] for k in some], "on" if on else "off"))


def _screen(open_=.45):
    """What the page shows: nothing, a real window, or an invented one."""
    if R.random() > open_:
        return {"now": NOW}
    if R.random() < .3:
        title, buttons = R.choice(NEW_FRONT)
        return {"now": NOW, "front": {"title": title, "text": "", "items": [_button(i, *b) for i, b in enumerate(buttons)]}}
    return SCREENS[R.choice([k for k in SCREENS if k not in TEST_WINDOWS and SCREENS[k].get("front")])]


def _button(r, name, t="", o=()):
    return {"r": r, "n": name, "t": t, "o": list(o), "now": {"sw": R.choice(["on", "off"]), "sl": f"{R.randrange(0, 101, 5)}%", "text": ""}.get(t, o[0] if o else None)}


# ── a button of the window in front ───────────────────────────────────────
def button_orders(many):
    real = [k for k in SCREENS if (k in TEST_WINDOWS) == TEST and SCREENS[k].get("front") and SCREENS[k]["front"]["items"]]
    done = 0
    while done < many:
        if R.random() < .4 and not TEST:
            title, buttons = R.choice(NEW_FRONT)
            screen = {"now": NOW, "front": {"title": title, "text": "", "items": [_button(i, *b) for i, b in enumerate(buttons)]}}
        else:
            screen = SCREENS[R.choice(real)]
        b = R.choice(screen["front"]["items"])
        said = " ".join(re.sub(r"[(,].*", "", b["n"]).split()[:R.choice([3, 4, 5])])
        if len(said) < 3 or not re.search("[A-Za-z]", said):
            continue
        n = said if R.random() < .5 else said.lower()
        if b["t"] == "sw":
            value = R.choice(["on", "off"])
            text = R.choice(ON if value == "on" else OFF).format(n=n)
        elif b["t"] == "sl":
            value = R.choice(["up", "down", "50%", "70%"])
            text = {"up": R.choice(UP[:6]), "down": R.choice(DOWN[:6])}.get(value, "set {n} to " + value).format(n=n, h=n, d=n)
        elif b["t"] == "sel" and b["o"]:
            value = R.choice(b["o"][:40])[:40]
            text = R.choice(["set {n} to {w}", "choose {w}", "{n}: {w}", "{w} please", "{w} karo", "I want {w}"]).format(n=n, w=value)
        elif b["t"] == "text":
            value = R.choice(FIND_WORDS)
            text = R.choice(TYPE).format(x=value)
        else:
            value, text = "", R.choice(PRESS).format(n=n)
        reach = Shown(text, screen)
        mark = f"b{b['r']}"
        if mark not in reach.buttons:
            continue
        alike = [m for m, x in reach.buttons.items() if x["n"].lower().startswith(said.lower())]
        if len(alike) > 1 or b["t"] != "sel" and any(tara_hands._known[k]["n"].lower() == said.lower() for k in reach.catalogue.values()):
            continue
        add("press", dress(text), reach, step("press", mark, value))
        done += 1


# ── entries that don't exist in the Studio, so that the list has to be read ─
def invented_orders(many):
    keep = dict(tara_hands._known)
    pool = {}
    for n, h, on, off in NEW_SWITCH:
        pool[f"opt:new-{n}"] = ({"n": n, "w": R.choice(["View, Show", "Settings, Look", "View, Sky", "Settings, Sound"]), "h": h, "t": "sw", "o": []}, on, off)
    for n, h in NEW_SLIDER:
        pool[f"opt:new-{n}"] = ({"n": n, "w": R.choice(["View, Show", "Settings, Picture"]), "h": h, "t": "sl", "o": [], "lo": 0, "hi": 1}, [], [])
    for n, o in NEW_CHOICE:
        pool[f"opt:new-{n}"] = ({"n": n, "w": R.choice(["View, Show", "Settings, Look"]), "h": "", "t": "seg", "o": [[w.lower(), w] for w in o]}, [], [])
    for n, h, on in NEW_WINDOW:
        pool[f"place:new-{n}"] = ({"n": n, "h": h}, on, [])
    tara_hands._known.update({k: v[0] for k, v in pool.items()})
    keys = list(pool)
    for i in range(many):
        key = keys[i % len(keys)]
        e, on, off = pool[key]
        if (on or off) and R.random() < .4:
            up = not off or R.random() < .5
            text, action, value = R.choice(on if up else off), "set" if key.startswith("opt:") else "open", ("on" if up else "off") if key.startswith("opt:") else ""
        else:
            text, action, value = order_for(key)
        near = R.sample([k for k in keys if k != key], R.choice([2, 3, 5]))
        gone = R.random() < .22
        if gone:                                      # it is wished for, but not on the list
            reach = Shown(text, _screen(.3), lost=[key], more=near)
            add("nothing", dress(text), reach, step("unclear"))
        else:
            reach = Shown(text, _screen(.3), more=[key, *near])
            add("invented", dress(text), reach, step(action, reach.mark[key], value))
    tara_hands._known.clear()
    tara_hands._known.update(keep)


# ── worlds, places, time, questions, talk ─────────────────────────────────
def fixed_orders(scale):
    def put(kind, text, *steps, before="", open_=.3):
        add(kind, dress(text), Shown(f"{text} {before}", _screen(open_)), *steps, before=before)

    cards = [(k, tara_ask.card_text(k)[0]) for k in NAMES if k.startswith("card:")]
    solar = [c for c in cards if re.match(r"card:(solar|moon)/", c[0])]
    some = lambda: R.choice(solar if R.random() < .6 else cards)
    for _ in range(int(330 * scale)):
        key, name = some()
        h, d = names_of(key)
        shown = re.sub(r"\s*\(.*\)", "", name)
        if d and R.random() < .2:
            text = R.choice(GO_D).format(d=R.choice(d))
        else:
            text = R.choice(GO).format(n=R.choice(h) if h and R.random() < .4 else shown)
        put("go", text, step("go_to", shown))
    for _ in range(int(60 * scale)):
        d, n = R.choice(MEANT)
        put("go", R.choice(["take me to {n}", "show me {n}", "go to {n}", "{n} dikhao", "fly to {n}"]).format(n=d), step("go_to", n))
    for _ in range(int(130 * scale)):
        n, w = R.choice(PLACES)
        put("place", R.choice(SEE).format(n=n, w=w), step("place", n, w))
    for _ in range(int(420 * scale)):
        key, name = some()
        h, d = names_of(key)
        shown = re.sub(r"\s*\(.*\)", "", name)
        text = R.choice(ASK_D).format(d=R.choice(d)) if d and R.random() < .2 else R.choice(ASK).format(n=R.choice(h) if h and R.random() < .3 else shown)
        put("question", text, step("question", shown), open_=.4)
    entries = list(tara_hands._known)
    for _ in range(int(160 * scale)):
        text = R.choice(ASK_ENTRY).format(n=lower(tara_hands._known[R.choice(entries)]["n"]))
        put("question", text, step("question"))
    for q in ASK_ANY * max(1, round(2 * scale)):
        put("question", q, step("question"), open_=.6)
    for q in CHAT * max(1, round(2 * scale)):
        put("talk", q, step("unclear"), open_=.5)
    for q in CALL_END * max(1, round(3 * scale)):
        put("end", q, step("end_call"))
    for book, action in ((TIME, "time"), (ZOOM, "zoom"), (NOTES, "moon_notes")):
        for value, says in book.items():
            for q in says * max(1, round(2 * scale)):
                put("time", q, step(action, "", value))
    for (what, world), says in TABLE.items():
        for q in says * max(1, round(2 * scale)):
            put("table", q, step("table", what, world))
    for use, says in USE.items():
        for q in says * max(1, round(3 * scale)):
            c = R.choice(LANDS)
            put("satellites", q.format(c=c), step("satellites", c, use))
    for said, subject in TOUR * max(1, round(4 * scale)):
        put("explore", R.choice(TOUR_SAY).format(t=said), step("explore", subject))
    for value, rows in (("", WAY), ("quick", WAY_FAST)):
        for worlds_, says in rows:
            for q in says * max(1, round(2 * scale)):
                put("route", q, step("route", " > ".join(worlds_), value))
    windows = [k for k in entries if not k.startswith("opt:") and k != "btn:exit"]
    for _ in range(int(150 * scale)):                 # "yes" and "take me there"
        x = R.random()
        if x < .45:
            key = R.choice(windows)
            before = R.choice(["", "The sky is full of surprises. ", "That is a good question. "]) + R.choice(OFFER).format(n=tara_hands._known[key]["n"])
            text = R.choice(SAY_YES)
            reach = Shown(f"{text} {before}", _screen(.4), must=[key])
            add("back", dress(text), reach, step("open", reach.mark[key]), before=before)
        elif x < .7:
            n, w = R.choice(PLACES)
            put("back", R.choice(THERE), step("place", n, w), before=R.choice(SPOT).format(n=n, w=w))
        else:
            _, name = some()
            name = re.sub(r"\s*\(.*\)", "", name)
            put("back", R.choice(THERE), step("go_to", name), before=R.choice(ABOUT).format(n=name))
    for _ in range(int(110 * scale)):                 # dates
        today = R.choice(TODAY)
        day, text = R.choice(_dates(today))
        reach = Shown(text, _screen(.2))
        add("date", dress(text), reach, step("set_date", "", day.isoformat()))
        OUT[-1]["messages"][0]["content"] = tara_ask._orders_short(today)


def _dates(today):
    months = "January February March April May June July August September October November December".split()
    any_ = date(R.randrange(1900, 2090), R.randrange(1, 13), R.randrange(1, 28))
    soon = date(today.year, R.randrange(1, 13), R.randrange(1, 28))
    return [(any_, f"{R.choice(['go to', 'show the sky on', 'set the date to', 'take me to'])} {any_.day} {months[any_.month - 1]} {any_.year}"), (any_, f"{any_.day} {months[any_.month - 1]} {any_.year} ka aasman dikhao"), (soon, f"set the clock to {soon.day} {months[soon.month - 1]}"),
            (today + timedelta(days=1), R.choice(["go to tomorrow", "kal ki tareekh lagao"])), (today - timedelta(days=1), "go to yesterday"), (date(1969, 7, 20), "show the day of the first Moon landing"), (date(2023, 8, 23), R.choice(["the day Chandrayaan 3 landed", "jis din chandrayaan 3 utra tha"])),
            (date(1947, 8, 15), R.choice(["how did the sky look when India became independent", "azaadi ke din ka aasman"])), (date(1957, 10, 4), "go to the day Sputnik was launched"), (date(1961, 4, 12), "the day Gagarin flew"), (date(today.year + 1, 1, 1), R.choice(["new year's day", "agle saal ka pehla din"]))]


def several(many):
    """Two to four of the single orders above as one sentence."""
    single = [x for x in OUT if x["kind"] in ("go", "place", "time") and len(json.loads(x["messages"][2]["content"])["steps"]) == 1]
    keys = [k for k in tara_hands._known if tara_hands._known[k].get("t") == "sw" or not k.startswith("opt:") and k != "btn:exit"]
    for _ in range(many):
        parts, must = [], []
        for _ in range(R.choice([2, 2, 2, 3, 4])):
            if R.random() < .45:
                key = R.choice(keys)
                text, action, value = order_for(key)
                parts.append((text, action, key, value))
                must.append(key)
            else:
                x = R.choice(single)
                s = json.loads(x["messages"][2]["content"])["steps"][0]
                text = next((x["text"][len(p):] for p in PRE if x["text"].lower().startswith(p.lower())), x["text"])
                parts.append((text.rstrip(".! "), s["action"], s["target"], s["value"]))
        said, steps = parts[0][0], []
        waits = [0]
        for p in parts[1:]:
            if R.random() < .3:
                s = R.choice([2, 3, 4, 5, 10, 15, 20])
                said += R.choice(WAIT)[0].format(s=s) + p[0]
                waits.append(s)
            else:
                said += R.choice(JOIN) + p[0]
                waits.append(0)
        if len(said) > 290:
            continue
        reach = Shown(said, _screen(.3), must=must)
        for (_, action, target, value), after in zip(parts, waits):
            steps.append(step(action, reach.mark.get(target, target), value, after))
        add("several", dress(said), reach, *steps)


def main():
    global NAMES, SCREENS, NOW, PLACES, TEST, NEW_SWITCH, NEW_WINDOW
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--home", default=str(ROOT / "user" / "tara"))
    ap.add_argument("--studio", default=str(HERE / "studio.json"))
    ap.add_argument("--out", default="orders.jsonl")
    ap.add_argument("--scale", type=float, default=1.0)
    ap.add_argument("--test", action="store_true", help="only what the lessons leave out: other windows, other invented names")
    a = ap.parse_args()
    tara.configure(ROOT, ROOT / "data", Path(a.home).parent)
    book = json.loads(Path(a.studio).read_text("utf-8"))
    tara_hands.learn(book["controls"])
    tara_find.corpus(book["lines"])
    SCREENS, PLACES = book["screens"], book["places"]
    NOW = next(iter(SCREENS.values()))["now"]
    NAMES = json.loads((ROOT / "web" / "packs" / "names.json").read_text("utf-8"))["names"]
    TEST = a.test
    NEW_SWITCH, NEW_WINDOW = (NEW_SWITCH[-4:], NEW_WINDOW[-4:]) if TEST else (NEW_SWITCH[:-4], NEW_WINDOW[:-4])
    if TEST:
        R.seed(99)
        button_orders(110)
        invented_orders(60)
        fixed_orders(0.05)
        several(20)
    else:
        catalogue_orders(int(900 * a.scale))
        button_orders(int(480 * a.scale))
        invented_orders(int(620 * a.scale))
        fixed_orders(a.scale)
        several(int(330 * a.scale))
    plain = lambda t: re.sub(r"\W+", " ", t.lower()).strip()
    kept_back = {plain(q) for f in ("held_out.json", "held_out_2.json") for q, _ in json.loads((HERE / f).read_text("utf-8"))["actions"]}      # the exam is never a lesson
    seen, rows = set(), []
    for x in OUT:
        if (mark := (x["text"].lower(), x["messages"][2]["content"], x["messages"][1]["content"][:400])) not in seen and plain(x["text"]) not in kept_back:
            seen.add(mark)
            rows.append(x)
    R.shuffle(rows)
    with open(a.out, "w", encoding="utf-8") as f:
        for x in rows:
            f.write(json.dumps(x, ensure_ascii=False) + "\n")
    count = {}
    for x in rows:
        count[x["kind"]] = count.get(x["kind"], 0) + 1
    print(len(rows), count, sum(len(m["content"]) for x in rows for m in x["messages"]) // len(rows), "letters each")
    tara.close()


if __name__ == "__main__":
    main()
