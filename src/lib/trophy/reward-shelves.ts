// The preview catalog is separate from real store items. No purchase IDs or prices.
export type RewardArt = "day" | "gift" | "island" | "cookies" | "swag" | "coffee" | "car" |
  "clock" | "spa" | "dinner" | "house" | "tickets" | "volunteer";

type Option = { label: string; detail: string };
export type RewardPreview = {
  name: string;
  art: RewardArt;
  detail: string;
  options?: Option[];
  amount?: number;
  limitPending?: boolean;
};

export type RewardShelf = {
  name: string;
  rank: number;
  rewards: RewardPreview[];
};

function giftOrDonation(amount: number): RewardPreview {
  return {
    name: "Gift card or donation", art: "gift", amount,
    detail: "Choose how you’d like to use the $" + amount + " reward.",
    options: [
      { label: "Gift card", detail: "Use a $" + amount + " gift card for something you’ve had your eye on." },
      { label: "Charity donation", detail: "Ramos James Law donates $" + amount + " to a charity you choose." },
    ],
  };
}

const shelves: RewardShelf[] = [
  {
    rank: 1, name: "Everyday Wins", rewards: [
      { name: "Sweet treat", art: "cookies", detail: "Pick a favorite dessert for your next afternoon break." },
      {
        name: "Coffee or lunch from Laura", art: "coffee", detail: "Laura picks up the tab.",
        options: [
          { label: "Coffee", detail: "Start your morning with your favorite coffee on Laura." },
          { label: "Lunch", detail: "Pick your favorite lunch and let Laura treat you." },
        ],
      },
      { name: "Car wash", art: "car", detail: "Enjoy a freshly washed car on your drive home.", limitPending: true },
      { name: "Ramos James Law swag", art: "swag", detail: "Choose a piece of firm gear to wear or use every day." },
      giftOrDonation(25),
    ],
  },
  {
    rank: 2, name: "Signature Perks", rewards: [
      {
        name: "Two hours back", art: "clock", detail: "Take two hours for yourself at the start or end of the day.",
        options: [
          { label: "Late start", detail: "Start work two hours later than usual." },
          { label: "Early Friday", detail: "Head out two hours early on a Friday." },
        ],
      },
      { name: "Spa visit", art: "spa", detail: "Make time for a spa treatment of your choice.", limitPending: true },
      { name: "Dinner for two", art: "dinner", detail: "Invite someone special to dinner at a restaurant you choose.", limitPending: true },
      { name: "House cleaning", art: "house", detail: "Have a professional clean your home and take a few chores off your list.", limitPending: true },
      giftOrDonation(50),
    ],
  },
  {
    rank: 3, name: "Grand Rewards", rewards: [
      {
        name: "A day off", art: "day", detail: "One day away from work, however you’d like to spend it.",
        options: [
          { label: "Birthday", detail: "Take your birthday off to celebrate." },
          { label: "Another day", detail: "Pick a day off that works for you and your team." },
        ],
      },
      {
        name: "Event tickets", art: "tickets", detail: "Choose a live event to look forward to.", limitPending: true,
        options: [
          { label: "Concert", detail: "See a favorite artist or band live." },
          { label: "Sports", detail: "Cheer on your team from the stands." },
          { label: "Comedy", detail: "Spend an evening at a comedy show." },
        ],
      },
      { name: "Paid volunteer day", art: "volunteer", detail: "Spend a paid workday volunteering for a cause you care about." },
      { name: "Three-day vacation", art: "island", detail: "Plan a three-day getaway. Travel details are still being worked out." },
      giftOrDonation(100),
    ],
  },
];

export function previewName(reward: RewardPreview) {
  return reward.amount ? "$" + reward.amount + " " + reward.name : reward.name;
}

// Preserve the other denominations and the donation choice when a single gift card goes live.
export function rewardShelves(listed: { name: string }[]): RewardShelf[] {
  const names = new Set(listed.map(item => item.name.trim().toLowerCase().replace(/\s+/g, " ")));
  return shelves.map(shelf => {
    const rewards = shelf.rewards.flatMap((reward): RewardPreview[] => {
      if (names.has(reward.name.toLowerCase()) || names.has(previewName(reward).toLowerCase())) return [];
      if (!reward.amount || !reward.options) return [reward];
      const options = reward.options.filter(({ label }) => {
        const name = label.toLowerCase();
        return !names.has(name) && !names.has("$" + reward.amount + " " + name) && !names.has(name + " $" + reward.amount);
      });
      if (!options.length) return [];
      if (options.length === 1) return [{ ...reward, name: options[0].label, detail: options[0].detail, options: undefined }];
      return [reward];
    });
    return { ...shelf, rewards };
  }).filter(shelf => shelf.rewards.length);
}
