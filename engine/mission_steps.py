"""The story of each mission in steps, for the mission guide (engine/guide.py, web/guide.js).

One step: (start, around, title, text, options). Times are UTC. A step lasts until the next one starts,
or until the option "until": the guide then jumps ahead. "around" names what the view is centred on:

* a body ("earth", "moon", "mars", "sun" ...): the path as seen from that body;
* "sunline": centred on Earth and turned with it, so that the Sun always stays on the same side. Only so
  does a path round the L1 point look like a loop.

"to" names the body the step leads to, "with" one to compare with; both are kept in view. "show" adds bodies. "near": show the path
and not the whole globe. "plan" marks a path that was
worked out ahead of time and not flown yet when the file was made.
"""

STEPS: dict[str, list[tuple]] = {
    # ── India ───────────────────────────────────────────────────────────────
    "chandrayaan3": [
        ("2023-07-14T09:26", "earth", "Launch into a long loop", "The rocket does not fly straight to the Moon. It leaves Chandrayaan-3 on a stretched loop round Earth: about 170 km up at the low end, 36,500 km at the high end.", {"until": "2023-07-15T06:40"}),
        ("2023-07-15T06:40", "earth", "Every push makes the loop longer", "Each time the craft swings low past Earth it can fire its engine. Five pushes in eleven days stretch the loop until its far end is 127,600 km away. This way a smaller rocket is enough.", {}),
        ("2023-07-31T18:30", "earth", "Off to the Moon", "One more push stretches the loop as far as the Moon. The craft coasts for five days. It aims ahead of the Moon, at the place where the Moon will be when it gets there.", {"to": "moon"}),
        ("2023-08-05T10:00", "moon", "Caught by the Moon", "Near the Moon the craft fires its engine against its own motion and slows down. Now the Moon's gravity can hold it, and it starts to circle the Moon.", {"until": "2023-08-06T17:20"}),
        ("2023-08-06T17:20", "moon", "Closer, circle by circle", "Four more braking burns make the circles smaller, from 18,000 km down to about 150 km above the ground.", {"until": "2023-08-16T03:30"}),
        ("2023-08-17T07:00", "moon", "The lander goes alone", "The lander, Vikram, separates with the rover Pragyan inside. From here on the path is Vikram's. The part that carried it stays in orbit.", {"until": "2023-08-17T13:00"}),
        ("2023-08-23T12:06", "moon", "Landing near the south pole", "Vikram starts to come down from about 30 km up and lands 19 minutes later, at 12:33 UTC: 6:03 in the evening in India. JPL's path ends about 1 km above the ground.", {"near": True}),
    ],
    "chandrayaan2": [
        ("2019-07-22T09:32", "earth", "Launch into a long loop", "The rocket leaves Chandrayaan-2 on a stretched loop round Earth, about 45,000 km long at the far end.", {"until": "2019-07-24T16:12"}),
        ("2019-07-24T16:12", "earth", "Every push makes the loop longer", "At the low end of the loop the craft fires its engine, again and again. Each push carries it farther out, until the far end is about 143,000 km away.", {"until": "2019-08-13T20:50"}),
        ("2019-08-13T20:50", "earth", "Off to the Moon", "The last push sends it to the Moon. It coasts for six days towards the place where the Moon will be.", {"to": "moon"}),
        ("2019-08-20T00:00", "moon", "Caught by the Moon", "The craft brakes with its engine and the Moon's gravity holds it. Four more burns bring it down from 18,000 km to about 120 km above the ground.", {"until": "2019-09-02T06:00"}),
        ("2019-09-02T07:30", "moon", "The lander goes alone", "Vikram separates from the orbiter. The path shown is the orbiter's.", {"until": "2019-09-02T13:30"}),
        ("2019-09-06T18:00", "moon", "The landing attempt", "Vikram loses contact in the last seconds of its way down, at 20:23 UTC, and hits the Moon. The orbiter, whose path you see, is still mapping the Moon years later.", {}),
    ],
    "mangalyaan": [
        ("2013-11-05T09:55", "earth", "Launch into a long loop", "A small rocket carries Mangalyaan into a stretched loop round Earth, 23,500 km high at the far end.", {"until": "2013-11-06T19:50"}),
        ("2013-11-06T19:50", "earth", "Every push makes the loop longer", "The craft fires its engine at the low end of each loop. After three weeks the far end is 193,000 km away.", {}),
        ("2013-11-30T19:19", "earth", "Leaving Earth", "A burn of 22 minutes makes it fast enough to leave Earth for good.", {"until": "2013-12-05T00:00"}),
        ("2013-12-05T00:00", "sun", "Ten months round the Sun", "The craft no longer circles Earth. Like a planet it goes round the Sun, slowly drifting outwards to meet Mars. Mars moves too, so it aims at the place where Mars will be.", {"to": "mars"}),
        ("2014-09-23T12:00", "mars", "Caught by Mars", "The engine, silent for ten months, burns for 24 minutes and slows the craft down so that Mars can hold it. India is the first country to do this at the first attempt.", {"until": "2014-09-27T14:00"}),
        ("2014-09-27T14:00", "mars", "Circling Mars", "It goes round Mars about once every three days, from 400 km up to 77,000 km away, far enough to take pictures of the whole planet. It worked until 2022.", {"until": "2014-10-07T00:00"}),
    ],
    "aditya": [
        ("2023-09-02T07:26", "earth", "Launch and longer loops", "Aditya-L1 starts on a loop round Earth. Four pushes make it longer, until the far end is 121,000 km away.", {"until": "2023-09-18T20:00"}),
        ("2023-09-18T20:00", "sunline", "On the way to L1", "The craft leaves Earth in the direction of the Sun. Its goal is not a planet but an empty point in space called L1, 1.5 million km away. That is only 1% of the way to the Sun.", {"to": "l1"}),
        ("2024-01-06T10:30", "sunline", "The first loop round L1", "At L1 the pulls of the Sun and Earth work together so that a craft keeps pace with Earth. Aditya-L1 fires its engine and starts to circle this point. One loop takes about six months.", {"to": "l1", "until": "2024-07-02T00:00"}),
        ("2024-07-02T00:00", "sunline", "Watching the Sun without a break", "From here no night and no eclipse ever hides the Sun. The craft goes on circling L1 and looks at the Sun all day, every day.", {"to": "l1", "until": "2025-06-30T00:00"}),
    ],
    # ── Japan, Korea, the UAE, China, Europe ────────────────────────────────
    "slim": [
        ("2023-09-07T00:33", "earth", "Loops round Earth", "SLIM is small and saves fuel. It first circles Earth on longer and longer loops.", {"until": "2023-09-30T17:00"}),
        ("2023-09-30T17:00", "earth", "First past the Moon, not to it", "SLIM swings close past the Moon, which throws it far out: about 1.4 million km from Earth.", {"to": "moon", "until": "2023-10-14T00:00"}),
        ("2023-10-14T00:00", "earth", "The long way round", "Far out, the Sun's pull changes the path a little. SLIM falls back and reaches the Moon slowly, so it needs little fuel to stop. The trip takes months, not days.", {"to": "moon", "until": "2023-12-25T06:00"}),
        ("2023-12-25T06:00", "moon", "Caught by the Moon", "SLIM brakes and goes into a stretched loop over the Moon's poles.", {"until": "2023-12-25T23:50"}),
        ("2024-01-19T14:50", "moon", "A landing on the spot", "SLIM comes down from 15 km and lands at 15:20 UTC, within about 100 m of its goal. Older landers had goals several kilometres wide. It ended up on its nose, but it worked.", {"near": True}),
    ],
    "danuri": [
        ("2022-08-04T23:52", "earth", "Straight past the Moon's orbit", "Danuri does not stop at the Moon's distance. It flies on, towards the Sun.", {"to": "moon", "until": "2022-08-12T00:00"}),
        ("2022-08-12T00:00", "earth", "The long way round", "It goes out about 1.5 million km, four times as far as the Moon. There the Sun's pull bends the path, and Danuri falls back so that it meets the Moon gently. This saves about a quarter of the fuel.", {"to": "moon", "until": "2022-12-16T12:00"}),
        ("2022-12-16T12:00", "moon", "Caught by the Moon", "Three braking burns in ten days turn a stretched loop into a small circle.", {"until": "2022-12-27T00:00"}),
        ("2022-12-29T00:00", "moon", "Circling 100 km up", "Danuri goes over the Moon's poles every two hours. The Moon turns below, so its cameras see all of it. South Korea is at the Moon.", {"until": "2022-12-29T12:00"}),
    ],
    "akatsuki": [
        ("2010-05-21T00:54", "earth", "Launch", "The rocket sends Akatsuki straight away from Earth, towards Venus.", {"until": "2010-05-23T00:00"}),
        ("2010-05-23T00:00", "sun", "Inwards to Venus", "Venus is closer to the Sun than Earth, so the craft falls inwards. The trip takes half a year.", {"to": "venus", "until": "2010-12-05T00:00"}),
        ("2010-12-05T12:00", "venus", "Missed", "The main engine should burn for 12 minutes to slow the craft down. It fails after less than 3. Venus bends the path but cannot hold the craft.", {"until": "2010-12-08T12:00"}),
        ("2010-12-08T12:00", "sun", "Five years of waiting", "Akatsuki circles the Sun a little faster than Venus does. The team works out how to meet the planet again, using only the small thrusters.", {"to": "venus", "until": "2015-12-05T00:00"}),
        ("2015-12-05T00:00", "venus", "The second chance", "Exactly five years later four small thrusters burn for 20 minutes, and this time Venus holds the craft. It watched the clouds of Venus until 2024.", {"until": "2016-01-09T00:00"}),
    ],
    "hayabusa2": [
        ("2014-12-03T06:30", "earth", "Launch", "Hayabusa2 leaves Earth to fetch a piece of an asteroid.", {"until": "2014-12-05T00:00"}),
        ("2014-12-05T00:00", "sun", "A year beside Earth", "It first goes round the Sun close to Earth, and comes back a year later.", {"to": "earth", "until": "2015-12-02T00:00"}),
        ("2015-12-02T00:00", "earth", "A swing past Earth", "Earth's gravity bends the path and speeds the craft up, without using fuel.", {"until": "2015-12-05T00:00"}),
        ("2015-12-05T00:00", "sun", "Chasing Ryugu", "Ion engines push very gently for months until the craft moves exactly like the asteroid Ryugu, which is only 900 m wide.", {"to": "ryugu", "until": "2018-06-27T00:00"}),
        ("2018-06-27T00:00", "sun", "Side by side with Ryugu", "For 17 months craft and asteroid go round the Sun together. Hayabusa2 touches the ground twice and shoots a small crater to collect dust from below the surface.", {"to": "ryugu", "until": "2019-11-13T00:00"}),
        ("2019-11-13T00:00", "sun", "The way home", "It carries 5 grams of Ryugu back to Earth.", {"to": "earth", "until": "2020-12-04T12:00"}),
        ("2020-12-04T12:00", "earth", "The sample lands, the craft flies on", "It drops the capsule, which lands in Australia, and swings past Earth for a new trip.", {"until": "2020-12-06T18:00"}),
        ("2020-12-06T18:00", "sun", "A second mission", "In July 2026 it flies past the asteroid Torifune. Its next goal, in 2031, is 1998 KY26, only about 11 m wide.", {"to": "torifune"}),
    ],
    "hope": [
        ("2020-07-19T23:08", "earth", "Launch", "A Japanese rocket sends the Arab world's first planet mission away from Earth.", {"until": "2020-07-21T12:00"}),
        ("2020-07-21T12:00", "sun", "Seven months to Mars", "Hope goes round the Sun on a path that slowly climbs from Earth's orbit to that of Mars. It aims at the place where Mars will be.", {"to": "mars", "until": "2021-02-09T00:00"}),
        ("2021-02-09T00:00", "mars", "Caught by Mars", "Six thrusters burn for 27 minutes, using half of the fuel. Hope slows down and Mars holds it, in a stretched loop.", {"until": "2021-02-14T12:00"}),
        ("2021-06-01T00:00", "mars", "High above the weather", "It moved up to a wide orbit, 20,000 to 43,000 km high, and goes round every 55 hours. From there it sees half of Mars at once, at all times of the day.", {"until": "2021-06-08T00:00"}),
    ],
    "tianwen1": [
        ("2020-07-23T12:00", "earth", "Leaving Earth", "A big rocket sends Tianwen-1 away: an orbiter, a lander and the rover Zhurong in one.", {"until": "2020-07-25T12:00"}),
        ("2020-07-25T12:00", "sun", "Six and a half months to Mars", "The craft goes round the Sun and slowly climbs to the orbit of Mars.", {"to": "mars", "until": "2021-02-07T00:00"}),
        ("2021-02-07T00:00", "mars", "Arrival at Mars", "The path ends where the engine starts to brake. Mars held the craft, and in May 2021 the rover Zhurong landed. Volunteers worked out this path from the radio signal.", {}),
    ],
    "hera": [
        ("2024-10-07T16:09", "earth", "Launch", "Hera leaves Earth, on its way to an asteroid that people have pushed.", {"until": "2024-10-09T12:00"}),
        ("2024-10-09T12:00", "sun", "On the way to Mars", "Hera does not go straight to its goal. Mars will help it on the way.", {"to": "mars", "until": "2025-03-11T00:00"}),
        ("2025-03-11T00:00", "mars", "A swing past Mars", "Hera passes 5,700 km above Mars. The planet's gravity bends the path towards the asteroids and saves fuel.", {"until": "2025-03-14T00:00"}),
        ("2025-03-14T00:00", "sun", "Catching up with Didymos", "Hera goes round the Sun until it meets the asteroid Didymos and its small moon Dimorphos, which NASA's DART hit in 2022.", {"to": "didymos", "until": "2026-11-04T00:00"}),
        ("2026-11-04T00:00", "sun", "Together with the asteroids", "Hera now flies beside them. Here they look like one point: open the close view on the mission's card to see all three. JPL's path is a prediction after 1 November 2026.", {"to": "didymos", "plan": True}),
    ],
    "marsexpress": [
        ("2003-06-02T19:14", "earth", "Launch", "A Soyuz rocket from Baikonur sends Mars Express straight away from Earth. In 2003 Mars came closer to Earth than it had in almost 60,000 years, so the trip is short.", {"until": "2003-06-04T12:00"}),
        ("2003-06-04T12:00", "sun", "Half a year to Mars", "The craft coasts round the Sun and drifts outwards. It aims at the place where Mars will be at Christmas.", {"to": "mars", "until": "2003-12-19T00:00"}),
        ("2003-12-19T00:00", "mars", "The lander goes alone", "On 19 December the craft lets go of Beagle 2, a small British lander that has no engine of its own. The path shown is that of Mars Express. Beagle 2 was never heard from again.", {"until": "2003-12-25T00:00"}),
        ("2003-12-25T00:00", "mars", "Caught by Mars", "On Christmas morning the main engine slows the craft down as it passes 450 km above the ground. Mars holds it on a very long loop, with its far end 183,000 km away.", {"until": "2004-01-04T13:00"}),
        ("2004-01-04T13:00", "mars", "Closer, loop by loop", "Out at the far end it has turned its path so that it crosses the poles. Now, each time it comes near Mars, short burns make the loop smaller: from 38,900 km down to 11,600 km.", {"until": "2004-01-28T19:40"}),
        ("2013-12-29T06:10", "mars", "Past the moon Phobos", "Ten years later it passes 45 km above Phobos, the larger of the two moons of Mars. That is too close for pictures: the craft measures how strongly the small moon pulls on it.", {"to": "phobos", "until": "2013-12-29T08:10"}),
        ("2026-12-01T00:00", "mars", "Still at work", "Mars Express was built for two years. After 23 years it still goes round Mars, from about 400 km to 10,400 km above the ground, once every seven hours.", {"until": "2026-12-03T00:00"}),
    ],
    "euclid": [
        ("2023-07-01T15:54", "earth", "Launch", "A Falcon 9 rocket sends Euclid straight out, away from the Sun. After a little more than two days it is already farther away than the Moon.", {"to": "moon", "until": "2023-07-04T00:00"}),
        ("2023-07-04T00:00", "sunline", "On the way to L2", "The goal is an empty point in space called L2, 1.5 million km behind Earth as seen from the Sun. The trip takes four weeks.", {"to": "l2", "until": "2023-07-28T00:00"}),
        ("2023-07-28T00:00", "sunline", "The first loop round L2", "At L2 the pulls of the Sun and Earth work together so that a craft keeps pace with Earth. Euclid goes round this point about twice a year. The Sun, Earth and Moon all stay on one side, so the telescope can look out into the dark without a break.", {"to": "l2", "until": "2024-02-14T00:00"}),
        ("2024-02-14T00:00", "sunline", "Mapping the dark Universe", "The big survey begins on 14 February 2024. For six years Euclid takes pictures of more than a billion galaxies. How they are spread out and slightly bent shows what dark matter and dark energy do.", {"to": "l2", "until": "2026-12-15T00:00"}),
        ("2026-12-15T00:00", "sunline", "The years ahead", "Euclid goes on circling L2 until its map is done. This part of the path is ESA's prediction.", {"to": "l2", "plan": True}),
    ],
    "didymos": [
        ("2021-11-26T00:00", "sun", "Before the hit", "Didymos and its small moon Dimorphos go round the Sun together. NASA's DART is on its way to them. They are no danger to Earth.", {"with": "earth", "until": "2022-09-26T23:14"}),
        ("2022-09-26T23:14", "sun", "DART hits Dimorphos", "On purpose, a craft of about 570 kg hits the small moon at 6 km a second. Its orbit round Didymos gets half an hour shorter. The way round the Sun looks the same as before.", {"with": "earth", "until": "2024-10-07T00:00"}),
        ("2024-10-07T00:00", "sun", "Hera comes to look", "Hera left Earth to see what the hit has done, and met the pair in November 2026.", {"with": "earth"}),
    ],
    # ── To the planets ──────────────────────────────────────────────────────
    "voyager1": [
        ("1977-09-05T14:00", "sun", "Out to Jupiter", "Voyager 1 leaves Earth faster than its twin and overtakes it.", {"to": "jupiter", "show": ["earth"], "until": "1979-03-02T00:00"}),
        ("1979-03-02T00:00", "jupiter", "A swing past Jupiter", "Jupiter's gravity bends the path and throws the craft on, faster than before. On the way it finds volcanoes on the moon Io.", {"until": "1979-03-08T12:00"}),
        ("1979-03-08T12:00", "sun", "On to Saturn", "With the speed from Jupiter the trip to Saturn takes 20 months.", {"to": "saturn", "show": ["earth", "jupiter"], "until": "1980-11-10T00:00"}),
        ("1980-11-10T00:00", "saturn", "Saturn and Titan", "The team steers close to the moon Titan. That bends the path up and out of the plane of the planets, so there is no way on to Uranus.", {"until": "1980-11-15T12:00"}),
        ("1980-11-15T12:00", "sun", "Out of the Sun's bubble", "In 1990 it looks back and takes the \"Pale Blue Dot\", a picture of Earth. In 2012 it leaves the bubble of the solar wind. No other thing made by people is as far away.", {"show": ["earth", "jupiter", "saturn", "neptune"], "until": "2026-12-01T00:00"}),
    ],
    "voyager2": [
        ("1977-08-20T15:32", "sun", "Out to Jupiter", "The four big planets stand in a row, as they do every 175 years. Voyager 2 can visit them all.", {"to": "jupiter", "show": ["earth"], "until": "1979-07-06T00:00"}),
        ("1979-07-06T00:00", "jupiter", "Jupiter", "Jupiter's gravity bends the path towards Saturn and speeds the craft up.", {"until": "1979-07-13T00:00"}),
        ("1979-07-13T00:00", "sun", "On to Saturn", "Two years to the next planet.", {"to": "saturn", "show": ["earth", "jupiter"], "until": "1981-08-23T12:00"}),
        ("1981-08-23T12:00", "saturn", "Saturn", "Voyager 2 passes just outside the rings. Saturn throws it on to Uranus.", {"until": "1981-08-28T18:00"}),
        ("1981-08-28T18:00", "sun", "The long way to Uranus", "Four and a half years.", {"to": "uranus", "show": ["jupiter", "saturn"], "until": "1986-01-22T18:00"}),
        ("1986-01-22T18:00", "uranus", "Uranus", "The only visit to this planet so far. It lies on its side, and so do its rings and moons.", {"until": "1986-01-26T18:00"}),
        ("1986-01-26T18:00", "sun", "On to Neptune", "Uranus bends the path once more, towards the last planet.", {"to": "neptune", "show": ["saturn", "uranus"], "until": "1989-08-24T00:00"}),
        ("1989-08-24T00:00", "neptune", "Neptune", "It flies low over Neptune's north pole. The planet bends the path downwards, past the moon Triton.", {"until": "1989-08-26T12:00"}),
        ("1989-08-26T12:00", "sun", "Out to the stars", "In 2018 it leaves the bubble of the solar wind, six years after its twin.", {"show": ["jupiter", "saturn", "uranus", "neptune"], "until": "2026-12-01T00:00"}),
    ],
    "pioneer10": [
        ("1972-03-03T02:05", "sun", "Through the asteroid belt", "Nobody knew if a craft could cross the belt of asteroids. Pioneer 10 did: the rocks are very far apart.", {"to": "jupiter", "show": ["earth", "mars"], "until": "1973-12-01T00:00"}),
        ("1973-12-01T00:00", "jupiter", "First at Jupiter", "It passes 132,000 km above the clouds. Jupiter bends the path and throws it out of the Solar System.", {"until": "1973-12-07T00:00"}),
        ("1973-12-07T00:00", "sun", "Out to the stars", "Its last weak signal came in January 2003. It carries a plaque with a greeting from people.", {"show": ["jupiter", "neptune"], "until": "2026-12-01T00:00"}),
    ],
    "pioneer11": [
        ("1973-04-06T02:26", "sun", "Out to Jupiter", "Pioneer 11 follows its twin a year later.", {"to": "jupiter", "show": ["earth"], "until": "1974-12-01T00:00"}),
        ("1974-12-01T00:00", "jupiter", "Round the back of Jupiter", "It passes three times closer than its twin. Jupiter turns the path almost right round, back across the Solar System.", {"until": "1974-12-05T12:00"}),
        ("1974-12-05T12:00", "sun", "Across to Saturn", "Saturn is on the other side of the Sun, so the trip takes almost five years.", {"to": "saturn", "show": ["earth", "jupiter"], "until": "1979-08-30T00:00"}),
        ("1979-08-30T00:00", "saturn", "First at Saturn", "The first visit to Saturn. The craft finds a new ring.", {"until": "1979-09-04T00:00"}),
        ("1979-09-04T00:00", "sun", "Out to the stars", "It leaves in the opposite direction to its twin. The last signal came in 1995.", {"show": ["jupiter", "saturn", "neptune"], "until": "2026-12-01T00:00"}),
    ],
    "newhorizons": [
        ("2006-01-19T20:00", "sun", "The fastest launch", "It leaves Earth faster than any craft before and passes the Moon's distance after nine hours.", {"to": "jupiter", "show": ["earth"], "until": "2007-02-28T00:00"}),
        ("2007-02-28T00:00", "sun", "A push from Jupiter", "Jupiter's gravity makes it faster and saves three years. Then it sleeps most of the way.", {"to": "pluto", "show": ["earth", "jupiter"], "until": "2015-07-13T12:00"}),
        ("2015-07-13T12:00", "pluto", "Past Pluto", "After nine years, one single pass at 14 km a second, 12,500 km above the ground. It is too fast to stop.", {"until": "2015-07-15T12:00"}),
        ("2015-07-15T12:00", "sun", "On to Arrokoth", "On 1 January 2019 it passes Arrokoth, two small worlds stuck together: the farthest thing ever visited.", {"to": "arrokoth", "show": ["jupiter", "neptune"], "until": "2019-01-01T06:00"}),
        ("2019-01-01T06:00", "sun", "Out to the stars", "It goes on through the Kuiper belt and still sends data.", {"show": ["jupiter", "neptune"], "until": "2026-12-01T00:00"}),
    ],
    "juno": [
        ("2011-08-05T17:19", "sun", "Two years to come back", "The rocket is not strong enough for a straight way to Jupiter. Juno flies out past Mars and falls back to Earth.", {"to": "earth", "show": ["mars"], "until": "2013-10-08T12:00"}),
        ("2013-10-08T12:00", "earth", "A swing past Earth", "Earth's gravity gives the missing speed. Juno passes 560 km above the ground.", {"until": "2013-10-10T18:00"}),
        ("2013-10-10T18:00", "sun", "Now to Jupiter", "Almost three more years.", {"to": "jupiter", "show": ["earth"], "until": "2016-07-04T00:00"}),
        ("2016-07-04T00:00", "jupiter", "Caught by Jupiter", "The engine burns for 35 minutes. Jupiter holds the craft in a very long loop.", {"until": "2016-08-27T00:00"}),
        ("2016-08-27T00:00", "jupiter", "Over the poles, again and again", "Every 53 days Juno dives between the planet and its belts of radiation, a few thousand kilometres above the clouds, and goes far out again. This is one such round.", {"until": "2016-10-19T12:00"}),
    ],
    "perseverance": [
        ("2020-07-30T12:52", "earth", "Launch", "The rover leaves Earth, packed in a round capsule.", {"until": "2020-08-01T12:00"}),
        ("2020-08-01T12:00", "sun", "Seven months to Mars", "The capsule goes round the Sun and climbs to the orbit of Mars. It aims at the place where Mars will be.", {"to": "mars", "until": "2021-02-18T06:00"}),
        ("2021-02-18T06:00", "mars", "Straight in", "No orbit first: the capsule goes straight into the air of Mars. Heat shield, parachute and a crane with rockets put the rover down in Jezero crater, 7 minutes after it meets the air.", {"until": "2021-02-18T20:38"}),
    ],
    "messenger": [
        ("2004-08-03T07:14", "sun", "The slow way inwards", "Falling straight towards the Sun would make the craft far too fast to stop at Mercury. So it takes six years and brakes with the help of planets.", {"to": "earth", "show": ["mercury", "venus"], "until": "2005-08-01T12:00"}),
        ("2005-08-01T12:00", "earth", "Past Earth", "The first of six passes. Each bends the path a little closer to the Sun.", {"until": "2005-08-04T00:00"}),
        ("2005-08-04T00:00", "sun", "Twice past Venus", "Venus pulls the path further in, in 2006 and in 2007.", {"to": "venus", "show": ["mercury", "earth"], "until": "2007-06-06T00:00"}),
        ("2007-06-06T00:00", "sun", "Three times past Mercury", "It meets Mercury in January and October 2008 and in September 2009. Every time it moves a little more like the planet itself.", {"to": "mercury", "show": ["venus", "earth"], "until": "2011-03-17T00:00"}),
        ("2011-03-17T00:00", "mercury", "Caught by Mercury", "The engine burns for 15 minutes and Mercury holds the craft: the first ever to circle this planet, twice a day.", {"until": "2011-03-20T00:00"}),
        ("2015-04-29T00:00", "mercury", "The end", "After four years the fuel is gone. The loop sinks lower and lower, and the craft hits Mercury on 30 April 2015.", {}),
    ],
    "bepicolombo": [
        ("2018-10-20T12:00", "sun", "Once round the Sun", "Two orbiters travel together, one from Europe and one from Japan. First they come back to Earth.", {"to": "earth", "show": ["mercury", "venus"], "until": "2020-04-09T00:00"}),
        ("2020-04-09T00:00", "earth", "Past Earth", "Earth slows the craft down, so that it falls inwards to Venus.", {"until": "2020-04-11T12:00"}),
        ("2020-04-11T12:00", "sun", "Twice past Venus", "Venus bends the path further in, in October 2020 and August 2021.", {"to": "venus", "show": ["mercury", "earth"], "until": "2021-08-11T00:00"}),
        ("2021-08-11T00:00", "sun", "Braking past Mercury", "It passes Mercury in October 2021, June 2022 and June 2023, only 200 km up. Each pass slows the craft down a little.", {"to": "mercury", "show": ["venus", "earth"], "until": "2023-06-20T00:00"}),
        ("2023-06-20T00:00", "sun", "Three more passes", "The path from here on is the first plan. Then the thrusters lost some power, so the way got longer, and the planned arrival moved from December 2025 to November 2026.", {"to": "mercury", "show": ["venus", "earth"], "until": "2025-01-10T00:00", "plan": True}),
    ],
    "juice": [
        ("2023-04-14T16:00", "sun", "Back to Earth first", "Jupiter is far and JUICE is heavy. It circles the Sun and comes back to pick up speed.", {"to": "earth", "until": "2024-08-18T12:00"}),
        ("2024-08-18T12:00", "earth", "Past the Moon and Earth", "The first pass of this kind: the Moon first, Earth a day later. They bend the path inwards to Venus.", {"show": ["moon"], "until": "2024-08-22T12:00", "plan": True}),
        ("2024-08-22T12:00", "sun", "Venus, Earth, Earth", "Venus in 2025 and Earth in 2026 and 2029 give the craft more and more speed. This part of the path is ESA's plan.", {"to": "earth", "show": ["venus"], "until": "2029-01-20T00:00", "plan": True}),
        ("2029-01-20T00:00", "sun", "Out to Jupiter", "Now it is fast enough. It arrives in July 2031 and will study the icy moons Europa, Ganymede and Callisto. The path is ESA's plan.", {"to": "jupiter", "show": ["earth"], "until": "2031-07-15T00:00", "plan": True}),
    ],
    "solarorbiter": [
        ("2020-02-10T04:56", "sun", "Inwards to the Sun", "Solar Orbiter leaves Earth and falls towards the Sun. Venus helps it to get closer.", {"to": "venus", "show": ["earth", "mercury"], "until": "2021-11-26T00:00"}),
        ("2021-11-26T00:00", "earth", "Past Earth", "One last pass, 460 km above the ground, before the real work starts.", {"until": "2021-11-28T12:00"}),
        ("2021-11-28T12:00", "sun", "Close to the Sun", "Twice a year it dives inside the orbit of Mercury, less than a third of Earth's distance from the Sun, behind a heat shield.", {"show": ["mercury", "venus", "earth"], "until": "2025-02-18T00:00"}),
        ("2025-02-18T00:00", "sun", "Up to see the poles", "Venus tilts the path out of the plane of the planets. For the first time we see the poles of the Sun. This part is ESA's plan.", {"show": ["mercury", "venus", "earth"], "until": "2030-01-01T00:00", "plan": True}),
    ],
    "soho": [
        ("1995-12-02T09:30", "sunline", "On the way to L1", "SOHO flies towards the Sun, but only 1% of the way: to L1, a point 1.5 million km from Earth.", {"to": "l1", "until": "1996-03-20T00:00"}),
        ("1996-03-20T00:00", "sunline", "Circling an empty point", "At L1 a craft keeps pace with Earth. SOHO goes round this point every six months and always sees the Sun.", {"to": "l1", "until": "1997-03-20T00:00"}),
        ("2024-01-01T00:00", "sunline", "Still there after 30 years", "It was planned for two years. It has found more than 5,000 comets close to the Sun.", {"to": "l1", "until": "2025-01-01T00:00"}),
    ],
    "stereoa": [
        ("2006-10-26T02:00", "earth", "The Moon helps", "Two twins loop round Earth until the Moon throws them out: STEREO-A ahead of Earth, STEREO-B behind it.", {"to": "moon", "until": "2007-01-05T00:00"}),
        ("2007-01-05T00:00", "sun", "A little faster than Earth", "Its way round the Sun is slightly shorter than Earth's, so every year it gets farther ahead.", {"with": "earth", "until": "2011-02-06T00:00"}),
        ("2011-02-06T00:00", "sun", "The far side of the Sun", "Now the twins stand on opposite sides of the Sun. For the first time all of it can be seen at once.", {"with": "earth", "until": "2015-07-01T00:00"}),
        ("2015-07-01T00:00", "sun", "Round again", "In August 2023 it overtakes Earth, 17 years after the launch.", {"with": "earth", "until": "2023-08-17T00:00"}),
    ],
    # ── To asteroids and comets ─────────────────────────────────────────────
    "dawn": [
        ("2007-09-27T14:00", "sun", "Out with ion engines", "Dawn's engine pushes no harder than a sheet of paper on your hand, but it pushes for years.", {"to": "mars", "show": ["earth"], "until": "2009-02-17T00:00"}),
        ("2009-02-17T00:00", "mars", "A swing past Mars", "Mars bends the path towards the asteroid belt. Dawn passes 550 km above it.", {"until": "2009-02-19T00:00"}),
        ("2009-02-19T00:00", "sun", "Up to Vesta", "The path winds outwards until the craft moves like Vesta, a world 525 km wide.", {"to": "vesta", "show": ["mars"], "until": "2011-07-16T00:00"}),
        ("2011-07-16T00:00", "sun", "A year at Vesta", "Dawn circles Vesta for 14 months. On this scale the two are one point.", {"to": "vesta", "show": ["mars"], "until": "2012-09-05T00:00"}),
        ("2012-09-05T00:00", "sun", "On to Ceres", "No craft had ever left one world to circle another. Ion engines make it possible.", {"to": "ceres", "show": ["vesta", "mars"], "until": "2015-03-06T00:00"}),
        ("2015-03-06T00:00", "sun", "At Ceres for good", "It finds bright spots of salt. The fuel ends in 2018, and Dawn still circles Ceres, silent.", {"to": "ceres", "show": ["mars"]}),
    ],
    "rosetta": [
        ("2014-01-01T00:00", "sun", "Waking up far from the Sun", "The data starts here, ten years after the launch. Rosetta has swung past Earth three times and past Mars once, and has slept for 31 months where sunlight is too weak for its panels. Now it wakes up and catches up with Comet 67P.", {"to": "churyumov", "show": ["earth", "mars", "jupiter"]}),
        ("2014-08-06T00:00", "sun", "Side by side with a comet", "Rosetta reaches the comet, 4 km wide, and goes with it. On 12 November 2014 the small lander Philae touches down.", {"to": "churyumov", "show": ["earth", "mars"], "until": "2015-08-13T00:00"}),
        ("2015-08-13T00:00", "sun", "Past the Sun and out again", "Near the Sun the ice boils off and the comet grows a tail. In September 2016 Rosetta lands on it, and that is the end.", {"to": "churyumov", "show": ["earth", "mars"], "until": "2016-09-30T10:00"}),
    ],
    "osirisrex": [
        ("2016-09-08T23:30", "sun", "A year beside Earth", "The craft goes round the Sun close to Earth and comes back a year later.", {"to": "earth", "until": "2017-09-21T12:00"}),
        ("2017-09-21T12:00", "earth", "A swing past Earth", "Earth tilts the path so that it matches that of the asteroid Bennu.", {"until": "2017-09-24T00:00"}),
        ("2017-09-24T00:00", "sun", "Chasing Bennu", "Bennu is only 500 m wide. The craft meets it in December 2018.", {"to": "bennu", "show": ["earth"], "until": "2018-12-03T00:00"}),
        ("2018-12-03T00:00", "sun", "Two years with Bennu", "It circles and maps the asteroid. On 20 October 2020 its arm touches the ground for a few seconds and takes a sample.", {"to": "bennu", "show": ["earth"], "until": "2021-05-10T00:00"}),
        ("2021-05-10T00:00", "sun", "The way home", "It carries 121 grams of Bennu.", {"to": "earth", "until": "2023-09-23T00:00"}),
        ("2023-09-23T00:00", "earth", "The sample lands", "The capsule comes down in the desert of Utah. The craft flies past Earth and on, to meet the asteroid Apophis in 2029.", {"until": "2023-09-25T12:00"}),
    ],
    # ── People to the Moon ──────────────────────────────────────────────────
    "apollo8": [
        ("1968-12-21T13:02", "earth", "Round Earth first", "Borman, Lovell and Anders circle Earth and check everything.", {"until": "1968-12-21T15:41"}),
        ("1968-12-21T15:41", "earth", "Off to the Moon", "The rocket burns once more. For the first time people leave Earth. They coast for three days towards the place where the Moon will be.", {"to": "moon", "until": "1968-12-24T09:00"}),
        ("1968-12-24T09:00", "moon", "Ten times round the Moon", "Behind the Moon, out of touch with Earth, they brake and go into orbit. On the fourth round they see Earth rise.", {"until": "1968-12-25T06:10"}),
        ("1968-12-25T06:10", "earth", "The way home", "One burn behind the Moon, and Earth's gravity does the rest. They land in the Pacific Ocean on 27 December.", {"to": "moon"}),
    ],
    "apollo11": [
        ("1969-07-19T19:38", "moon", "Circling the Moon", "Armstrong, Aldrin and Collins go round the Moon every two hours, 110 km up. The data starts here, after the trip from Earth.", {"until": "1969-07-19T23:40"}),
        ("1969-07-20T17:44", "moon", "The Eagle lands", "Armstrong and Aldrin leave in the lander Eagle and set down at 20:17 UTC. The path you see is Collins's, in the main craft Columbia.", {"until": "1969-07-20T21:44"}),
        ("1969-07-21T17:54", "moon", "Together again", "After 21 hours on the ground Eagle takes off and meets Columbia. Soon after, they start for home.", {"until": "1969-07-21T21:54"}),
    ],
    "apollo15": [
        ("1971-07-30T01:00", "moon", "Low over the Moon", "Lander and main craft dive together to 15 km above the ground, to save the lander fuel. The data starts here.", {"until": "1971-07-30T09:00"}),
        ("1971-07-30T20:30", "moon", "Scott and Irwin land", "They set down at 22:16 UTC beside a deep valley and drive the first car on the Moon. The path you see is Worden's, in the main craft, 100 km up.", {"until": "1971-07-31T02:30"}),
    ],
    "artemis1": [
        ("2022-11-16T08:18", "earth", "Off to the Moon", "The new Moon rocket sends the capsule Orion on its way, with no people on board.", {"to": "moon", "until": "2022-11-21T00:00"}),
        ("2022-11-21T00:00", "moon", "Close past the Moon", "Orion passes 130 km above the ground. The Moon bends its path outwards.", {"until": "2022-11-22T12:00"}),
        ("2022-11-22T12:00", "earth", "Far beyond the Moon", "It goes half round the Moon in a wide orbit, 432,000 km from Earth: farther than any craft made for people had been.", {"to": "moon", "until": "2022-12-05T00:00"}),
        ("2022-12-05T00:00", "moon", "Past the Moon again", "A second close pass throws it back towards Earth.", {"until": "2022-12-06T12:00"}),
        ("2022-12-06T12:00", "earth", "The way home", "Orion meets the air at 11 km a second, tests its heat shield and lands in the Pacific Ocean on 11 December.", {"to": "moon"}),
    ],
    "artemis2": [
        ("2026-04-02T02:00", "earth", "A day round Earth", "Wiseman, Glover, Koch and Hansen first make a big loop round Earth and test the craft close to home.", {"until": "2026-04-02T23:50"}),
        ("2026-04-02T23:50", "earth", "Off to the Moon", "One burn, and they coast for four days. If anything fails, the Moon's gravity still brings them back.", {"to": "moon", "until": "2026-04-05T18:00"}),
        ("2026-04-05T18:00", "moon", "Round the far side", "They pass 6,500 km behind the Moon without stopping: the first people there since 1972.", {"until": "2026-04-07T18:00"}),
        ("2026-04-07T18:00", "earth", "Falling home", "The Moon has turned them round. Earth pulls them back for a landing in the Pacific Ocean.", {"to": "moon"}),
    ],
    # ── Visitors from other stars ───────────────────────────────────────────
    "oumuamua": [
        ("2017-04-01T00:00", "sun", "Falling in from the stars", "Nobody sees it come. It is not bound to the Sun: it arrives from another star system, steeply from above.", {"show": ["earth", "mercury"], "until": "2017-09-09T12:00"}),
        ("2017-09-09T12:00", "sun", "Round the Sun and off", "The Sun bends its path but cannot hold it. It is found on 19 October 2017, when it has already passed Earth.", {"to": "earth", "show": ["mercury"], "until": "2018-01-15T00:00"}),
        ("2018-01-15T00:00", "sun", "Gone for good", "It leaves the Solar System and will never come back.", {"show": ["earth", "jupiter"], "until": "2020-01-01T00:00"}),
    ],
    "borisov": [
        ("2019-02-01T00:00", "sun", "A comet from another star", "It comes from far outside the Solar System. Gennady Borisov finds it on 30 August 2019 with a telescope he built himself.", {"show": ["earth", "mars"], "until": "2019-12-08T00:00"}),
        ("2019-12-08T00:00", "sun", "Past the Sun and away", "At its closest it is twice as far from the Sun as Earth. The Sun bends its path only a little, and it flies off to the stars.", {"show": ["earth", "mars"], "until": "2020-12-01T00:00"}),
    ],
    "atlas3i": [
        ("2025-05-01T00:00", "sun", "The third visitor", "A telescope in Chile finds it on 1 July 2025. It is faster than the two before it.", {"show": ["earth", "mars", "jupiter"], "until": "2025-10-03T00:00"}),
        ("2025-10-03T00:00", "sun", "Past Mars and the Sun", "It passes Mars on 3 October and is closest to the Sun on 29 October. It is no danger to Earth, which is far away.", {"to": "mars", "show": ["earth"], "until": "2025-12-19T00:00"}),
        ("2025-12-19T00:00", "sun", "Off to the stars", "On the way out it passes Jupiter in March 2026. It will never come back.", {"to": "jupiter", "show": ["earth", "mars"], "until": "2026-06-01T00:00"}),
    ],
}
