import ChatApp from "@/components/ChatApp";
import { loadGames, toSummary } from "@/lib/games";

export default function Home() {
  const games = loadGames().map(toSummary);
  return <ChatApp games={games} />;
}
