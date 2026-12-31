/**
 * The web's boards: places where people write. Each has posts that come with
 * it (`seeds`, a few of them up at a time) and gets new ones from characters
 * now and then (`content_web_post.txt`), and you can write there too. A new
 * board is only data; ids are stored.
 */
export interface Board {
	id: string;
	/** How likely a character's next post lands here, against the others. */
	weight: number;
	/** What it is, for the writer. */
	about: string;
	/** What a post there can be, one drawn each time. */
	kinds: readonly string[];
	/** Posts have a subject line. */
	subject: boolean;
	/** Posts are about a place, with 1-5 stars. */
	review: boolean;
	/** Who wrote it is never told. */
	anonymous: boolean;
	/** People can answer. */
	replies: boolean;
	/** What the name of an anonymous poster says. */
	someone: string;
	/** Null where you can't post. */
	compose: { label: string; placeholder: string } | null;
	seeds: readonly { author: string; subject?: string; text: string; stars?: number; place?: string; replies?: readonly { author: string; text: string }[] }[];
}

export const BOARDS: readonly Board[] = [
	{
		id: 'stoop',
		weight: 4,
		about: 'The Stoop, a neighbourhood forum where people in the city complain, ask, warn each other and argue about small things.',
		kinds: [
			'A complaint about something a neighbour does. {{char}} is properly annoyed about something small.',
			'A question to the neighbourhood that is a bit odd, asked as if it were normal.',
			'Something strange {{char}} saw or heard near home, told plainly.',
			'{{char}} is giving something away or looking for something, with a reason that says too much.',
			'An opinion about how people in the building or the street ought to behave.',
			'A small nice thing somebody did, that {{char}} wants people to know about.'
		],
		subject: true,
		review: false,
		anonymous: false,
		replies: true,
		someone: 'A neighbour',
		compose: { label: 'New topic', placeholder: 'What do the neighbours need to know?' },
		seeds: [
			{
				author: 'mill_lane_marge',
				subject: 'Whoever is moving furniture at 3am',
				text: 'What are you moving. Where is it going. You must have been round the whole flat by now.',
				replies: [
					{ author: 'flat6', text: "It's me, sorry. I can't decide where the sofa goes." },
					{ author: 'mill_lane_marge', text: 'By the window.' },
					{ author: 'flat6', text: 'oh that is better' }
				]
			},
			{ author: 'dieter_r', subject: 'Free: 14 bread rolls', text: 'Long story. Collection only.', replies: [{ author: 'croissantgate', text: 'Is this THE Dieter' }] },
			{
				author: 'no_more_bagpipes',
				subject: 'To the bagpipe person',
				text: "You've got better. I still hate it, but I wanted to be fair.",
				replies: [{ author: 'piper4B', text: 'This means more to me than you know' }]
			},
			{ author: 'concerned_dad', subject: 'Has anyone seen a small robot vacuum', text: "It got out when I took the bins down. Answers to nothing. It'll be heading downhill." },
			{
				author: 'tall_paul',
				subject: 'Lift etiquette',
				text: 'If I am already in the lift and you see me and I see you, you have to get in. You cannot say "I\'ll wait for the next one." I live with that all day.',
				replies: [{ author: 'mill_lane_marge', text: 'You hum, Paul.' }]
			},
			{ author: 'gretacable', subject: 'PLEASE stop digging on Depot Road', text: "There's one cable. I've said this. There's ONE cable." },
			{ author: 'plantsonly', subject: 'Swap: big fern for a smaller fern', text: 'It looks at me when I eat.' },
			{
				author: 'newhere22',
				subject: 'Just moved in, what should I know?',
				text: "Hi all! Third floor. What's good round here?",
				replies: [
					{ author: 'tall_paul', text: 'Kebabs after two. Noodles any time.' },
					{ author: 'mill_lane_marge', text: "Don't sit on table 2." },
					{ author: 'colin_n3', text: 'Ride the N3 once, top deck, at night. Then you live here.' }
				]
			}
		]
	},
	{
		id: 'forkful',
		weight: 3,
		about: 'Forkful, a site where people review places in the city, mostly places to eat.',
		kinds: [
			'A review that is fair and exact about what was good and what was not.',
			'A review that takes the stars off for something that has nothing to do with the place.',
			'A glowing review by somebody who had a really good hour there.',
			'A review that is mostly about the person at the next table.',
			'A short review by somebody who goes there all the time.'
		],
		subject: false,
		review: true,
		anonymous: false,
		replies: true,
		someone: 'A diner',
		compose: { label: 'Write a review', placeholder: 'How was it?' },
		seeds: [
			{ author: 'hungry_hugo', place: 'ramen', stars: 5, text: 'I asked for extra egg. He gave me two and said nothing. This man understands me.' },
			{ author: 'Linda P.', place: 'cafe', stars: 4, text: "Lovely cake. Took a star off because my ex-husband likes it here. That's not the café's fault, but it's not mine either.", replies: [{ author: 'Keith P.', text: 'I was here first' }] },
			{ author: 'gymrat_glen', place: 'gym', stars: 2, text: 'No food at all. Not sure what I expected.' },
			{ author: 'M. Tibbs', place: 'bar', stars: 5, text: 'I went in for one drink and came out with a business partner and a hat.' },
			{ author: 'quietdiner', place: 'ramen', stars: 3, text: 'Too loud to read. I could hear a man break up with someone over the phone, and then order gyoza. The gyoza were good.' },
			{ author: 'trolleydave', place: 'market', stars: 1, text: 'They moved the eggs. They were by the bread for eleven years. I walked round for so long that a member of staff asked if I was OK, and I was not.' }
		]
	},
	{
		id: 'missed',
		weight: 3,
		about: 'Missed Connections, a site where people post anonymously about a stranger they noticed in the city and did not speak to, hoping the stranger reads it.',
		kinds: ['Hopeful and a bit shy.', 'Funny about their own cowardice.', 'Short, and to the point.', 'Not romantic at all: they just want to say thank you, or sorry, or ask one question.'],
		subject: true,
		review: false,
		anonymous: true,
		replies: false,
		someone: 'Somebody who said nothing',
		compose: { label: 'Post about somebody', placeholder: 'You were… I was…' },
		seeds: [
			{ author: '', subject: 'Red coat, N3, front seat upstairs', text: "You had the whole seat, and you moved your bag so I could sit. I was too surprised to say anything. I've been taking the N3 for no reason since." },
			{ author: '', subject: 'You had the last trolley', text: "At FreshWay, about six. You had the last one and I had my arms full of tins. You saw me and pushed it over without a word, then walked round with twelve things balanced on your chin. I think about you when I buy beans." },
			{ author: '', subject: 'To the woman who laughed at the pigeon', text: "Outside the town hall. Gerald did his walk and you laughed so hard you had to hold on to a post. I wanted to say his name is Gerald." },
			{ author: '', subject: 'We both reached for the same melon', text: "I said 'you have it'. You said 'no, you have it'. Neither of us has it. I went back and it was still there. Do you want to share a melon?" }
		]
	},
	{
		id: 'confess',
		weight: 3,
		about: 'The Booth, a site where people in the city confess things anonymously. Mostly small, sometimes not.',
		kinds: [
			'Something petty {{char}} did and got away with.',
			'A lie {{char}} has kept up for far too long about something harmless.',
			'Something {{char}} secretly likes, or secretly cannot stand.',
			'Something {{char}} regrets, told short and straight, no joke.',
			'Something {{char}} has never told a particular person, without saying who.'
		],
		subject: false,
		review: false,
		anonymous: true,
		replies: false,
		someone: 'Somebody in the city',
		compose: { label: 'Confess something', placeholder: "Nobody will know it's you." },
		seeds: [
			{ author: '', text: "I told my colleagues I was allergic to cake because I didn't want to sing. That was six years ago. I've had to watch 40 cakes." },
			{ author: '', text: "I'm the one who moves the sign on the croissant shop. I'll never stop." },
			{ author: '', text: 'I wave back at people who were waving at someone else, and then I pretend I was stretching. I have a whole stretch now. It takes a minute.' },
			{ author: '', text: "My neighbour thinks her plant is doing well. It died in spring. I've replaced it four times." },
			{ author: '', text: "I say I'm a morning person. I just never went to bed." },
			{ author: '', text: "I call the talking clock because it's a nice voice." },
			{ author: '', text: "I kept his mug. I told him it broke." }
		]
	}
];

/** Under a character's homepage: `guest:<character id>`. The owner answers. */
export const GUESTBOOK: Omit<Board, 'id' | 'weight'> = {
	about: 'the guestbook on their own homepage, where visitors leave a line',
	kinds: [],
	subject: false,
	review: false,
	anonymous: false,
	replies: false,
	someone: 'A visitor',
	compose: { label: 'Sign the guestbook', placeholder: 'Say hello' },
	seeds: []
};

export const getBoard = (id: string): (Omit<Board, 'weight'> & { id: string }) | null =>
	/^guest:\d+$/.test(id) ? { ...GUESTBOOK, id } : (BOARDS.find((b) => b.id === id) ?? null);
