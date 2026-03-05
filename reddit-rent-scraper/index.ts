// Import libraries (No Google Maps Client!)
import snoowrap from 'snoowrap';
import * as dotenv from 'dotenv';

// Load environment variables
dotenv.config();

// --- 1. Initialize Reddit Client ---

const redditClient = new snoowrap({
    userAgent: 'MyFlatFinder v1.0',
    clientId: process.env.REDDIT_CLIENT_ID!,
    clientSecret: process.env.REDDIT_CLIENT_SECRET!,
    username: process.env.REDDIT_USERNAME!,
    password: process.env.REDDIT_PASSWORD!,
});

// --- 2. Define Your Priorities ---

const SUBREDDITS_TO_SEARCH = ['bangalore', 'bangalorerentals', 'BangaloreSocial'];
const SEARCH_QUERY = 'flatmate OR replacement OR 3bhk OR 2bhk OR 1bhk';

// We'll give each location a priority score (lower is better)
const LOCATION_PRIORITY: { [key: string]: number } = {
    'hsr sector 7': 1,
    'hsr': 2,
    'koramangala': 3,
    'jayanagar': 4,
    'indiranagar': 5,
};

// --- 3. Main Function ---

async function findFlats() {
    console.log('Searching Reddit...');

    const allPosts: snoowrap.Submission[] = [];
    for (const sub of SUBREDDITS_TO_SEARCH) {
        try {
            const posts = await redditClient.getSubreddit(sub).search({
                query: SEARCH_QUERY,
                sort: 'new',
                time: 'week', // Look at posts from the last week
            });
            allPosts.push(...posts);
        } catch (error) {
            console.error(`Error fetching from r/${sub}:`, error);
        }
    }

    console.log(`Found ${allPosts.length} potential posts. Filtering...`);

    const candidates: any[] = [];

    for (const post of allPosts) {
        const title = post.title.toLowerCase();
        const body = post.selftext.toLowerCase();
        const content = title + ' ' + body;

        // --- 4. Parse ALL data using text/regex ---
        const rent = parseRent(content);
        const deposit = parseDeposit(content);
        const bhk = parseBhk(content);
        const location = findLocation(content);

        // --- 5. Apply your hard filters ---

        // Filter out if rent > 25k (or if not found)
        if (rent === null || rent > 25000) {
            continue;
        }

        // Filter out if deposit > 100k (your P4 max)
        if (deposit !== null && deposit > 100000) {
            continue;
        }

        // Filter out if location is unknown
        if (location === null) {
            continue;
        }

        // Add to our list
        candidates.push({
            title: post.title,
            url: post.url,
            rent: rent,
            deposit: deposit,
            bhk: bhk, // Will be 3, 2, 1, or 0
            location: location.name,
            locationPriority: location.priority, // Will be 1, 2, 3...
            depositPriority: getDepositPriority(deposit), // Will be 0, 1, 2, 3
        });
    }

    // --- 6. Sort by YOUR full priority list ---
    candidates.sort((a, b) => {
        // P1: BHK (3bhk > 2bhk > 1bhk) - Higher is better
        if (a.bhk !== b.bhk) {
            return b.bhk - a.bhk;
        }
        // P2: Location (HSR Sector 7 first) - Lower score is better
        if (a.locationPriority !== b.locationPriority) {
            return a.locationPriority - b.locationPriority;
        }
        // P3: Rent (Total max 25k) - Lower is better
        if (a.rent !== b.rent) {
            return a.rent - b.rent;
        }
        // P4: Deposit (P0 > P1...) - Lower score is better
        return a.depositPriority - b.depositPriority;
    });

    // --- 7. Display ---
    console.log('\n--- Top Flatmate Options (100% Free Search) ---');
    candidates.slice(0, 10).forEach(c => {
        console.log(`
    ---------------------------------
    Title: ${c.title}
    BHK: ${c.bhk || 'N/A'} | Location: ${c.location} (Prio: ${c.locationPriority})
    Rent: ${c.rent} | Deposit: ${c.deposit} (Prio: ${c.depositPriority})
    URL: ${c.url}
    `);
    });
}

// --- Helper Functions ---

function parseRent(content: string): number | null {
    // Finds "20k", "20000", "20,000", "rent 20k"
    const match = content.match(/(?:rent|total)\s*?(\d{1,3})(?:k|000|,000)/);
    if (match && match[1]) {
        return parseInt(match[1], 10) * 1000;
    }
    // Finds "rent 25000"
    const match2 = content.match(/(?:rent|total)\s*?(\d{4,5})/);
    if (match2 && match2[1]) {
        const rent = parseInt(match2[1], 10);
        if (rent > 5000 && rent < 30000) return rent; // Plausibility check
    }
    return null;
}

function parseDeposit(content: string): number | null {
    // Finds "50k deposit", "deposit 100k", "75,000"
    const match = content.match(/(?:deposit|dep)\s*?(\d{1,3})(?:k|000|,000)/);
    if (match && match[1]) {
        return parseInt(match[1], 10) * 1000;
    }
    // Finds "deposit 50000"
    const match2 = content.match(/(?:deposit|dep)\s*?(\d{4,6})/);
    if (match2 && match2[1]) {
        return parseInt(match2[1], 10);
    }
    return null;
}

function getDepositPriority(deposit: number | null): number {
    if (deposit === null) return 99; // Unknown
    if (deposit === 0) return 0; // p0
    if (deposit <= 50000) return 1; // p1
    if (deposit <= 75000) return 2; // p3 (typo in prompt, assuming p2)
    if (deposit <= 100000) return 3; // p4
    return 99; // > 100k (we filter this out anyway)
}

function parseBhk(content: string): number {
    if (content.includes('3bhk') || content.includes('3 bhk')) return 3;
    if (content.includes('2bhk') || content.includes('2 bhk')) return 2;
    if (content.includes('1bhk') || content.includes('1 bhk')) return 1;
    return 0; // Not specified or not 1/2/3
}

function findLocation(content: string): { name: string, priority: number } | null {
    // Check in order of priority
    for (const [loc, priority] of Object.entries(LOCATION_PRIORITY)) {
        if (content.includes(loc)) {
            return { name: loc, priority: priority };
        }
    }
    return null; // No priority location found
}

// Run the script
findFlats().catch(console.error);
