import { engineNames } from "../engines";
import { UiSelect } from "./ui/UiSelect";
import {Terminal,X} from "lucide-react";
import {useEffect,useRef} from "react";
import type { Game } from "../types";

type Session = { game: Game; running: boolean };
export function SessionTabs({
  tabs,
  selected,
  select,games=[],launch,close,
}: {
  tabs: Session[];
  games?:Game[]; launch?:(game:Game)=>void; close?:(id:string)=>void;
  selected?: string;
  select: (g: Game) => void;
}) {
  const rail=useRef<HTMLDivElement>(null);
  const available=games.filter(g=>!tabs.some(t=>t.running&&t.game.id===g.id));
  useEffect(()=>{rail.current?.querySelector('[aria-pressed=true]')?.scrollIntoView?.({block:"nearest",inline:"nearest"})},[selected]);
  return (
    <nav className="console-tabs" aria-label="Sessões de jogo">
      <strong><Terminal size={17}/>Console</strong><div ref={rail} className="session-rail">
      {tabs.map(({ game, running }) => (
        <div className="session-tab" key={game.id}><button
          data-tip={game.name}
          aria-pressed={selected === game.id}
          onClick={() => select(game)}
        >
          <i
            className={running ? "live" : ""}
            aria-label={running ? "Em execução" : "Encerrado"}
          />
          <span>{game.name}</span>
        </button>
        {!running&&close&&<button className="dismiss-session" onClick={()=>close(game.id)} aria-label={"Fechar aba de "+game.name}><X size={14}/></button>}
        </div>
      ))}
      {launch && <UiSelect variant="session" groupNames={engineNames} ariaLabel="Nova sessão" value="" searchable={available.length > 5}
        options={available.map(game => ({value: game.id, label: game.name, group: game.engine, image: game.iconData}))}
        onChange={id => {const game = available.find(g => g.id === id); if(game) launch(game);}}/>}</div>
    </nav>
  );
}
