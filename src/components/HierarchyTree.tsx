import React, { useState, useMemo } from 'react';
import { Representante, GerenteDistrito, isRepActive, isGdActive } from '../types/contact';
import {
  Stethoscope,
  ShoppingBag,
  Layers,
  Network,
} from 'lucide-react';

interface HierarchyTreeProps {
  reps: Representante[];
  gds: GerenteDistrito[];
  onSelectRep: (rep: Representante) => void;
  onSelectGd: (gd: GerenteDistrito) => void;
}

const INTERFACE_LIGHT_PALETTE = {
  canvasBg: 'bg-gradient-to-b from-[#F0F7FF] via-[#F5F9FF] to-[#EAF3FF] border-blue-200/80',
  connectorColor: 'bg-[#0342D4]/45',
  leaderMedicaNode:
    'bg-[#0342D4] text-white border-2 border-[#0232A3] shadow-xs',
  leaderComercialNode:
    'bg-[#0D9088] text-white border-2 border-[#0A6E68] shadow-xs',
  blueTeam: {
    managerNode:
      'bg-[#0342D4] hover:bg-[#0236B0] text-white border border-[#0232A3] shadow-xs',
    repNode:
      'bg-[#DBEAFE] hover:bg-[#BFDBFE] text-[#1E3A8A] border border-[#93C5FD] shadow-2xs',
    teamConnector: 'bg-[#0342D4]',
  },
  greenTeam: {
    managerNode:
      'bg-[#0D9088] hover:bg-[#0B7A73] text-white border border-[#096963] shadow-xs',
    repNode:
      'bg-[#D2F0EE] hover:bg-[#B8E6E2] text-[#08544F] border border-[#7ACBC5] shadow-2xs',
    teamConnector: 'bg-[#0D9088]',
  },
};

export const HierarchyTree: React.FC<HierarchyTreeProps> = ({
  reps,
  gds,
  onSelectRep,
  onSelectGd,
}) => {
  const [activeDivision, setActiveDivision] = useState<'medica' | 'comercial' | 'all'>('medica');
  const [selectedRegion, setSelectedRegion] = useState<string>('all');

  const palette = INTERFACE_LIGHT_PALETTE;

  // Group managers by division
  const medicaGds = useMemo(() => {
    return gds.filter(
      (g) =>
        g.supervisor?.toUpperCase() === 'ISABEL MEDINA' ||
        !g.cargo.toUpperCase().includes('COORDINADOR')
    );
  }, [gds]);

  const comercialGds = useMemo(() => {
    return gds.filter(
      (g) =>
        g.supervisor?.toUpperCase() === 'JUANITA HURTADO' ||
        g.cargo.toUpperCase().includes('COORDINADOR')
    );
  }, [gds]);

  // Unique regions list filtered dynamically according to the selected representative division
  const availableRegions = useMemo(() => {
    const sourceGds =
      activeDivision === 'medica'
        ? medicaGds
        : activeDivision === 'comercial'
        ? comercialGds
        : gds;
    const set = new Set<string>();
    sourceGds.forEach((g) => {
      if (g.region) set.add(g.region.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [gds, medicaGds, comercialGds, activeDivision]);

  const handleSelectDivision = (division: 'medica' | 'comercial' | 'all') => {
    setActiveDivision(division);
    if (selectedRegion !== 'all') {
      const targetGds =
        division === 'medica'
          ? medicaGds
          : division === 'comercial'
          ? comercialGds
          : gds;
      const hasRegion = targetGds.some(
        (g) => g.region?.trim().toUpperCase() === selectedRegion.toUpperCase()
      );
      if (!hasRegion) {
        setSelectedRegion('all');
      }
    }
  };

  // Robust lookup of reps by manager with alias and canonical resolution
  const managerToReps = useMemo(() => {
    const map: Record<string, Representante[]> = {};
    gds.forEach((g) => {
      map[g.nombre.trim()] = [];
    });
    reps.forEach((r) => {
      const repMgr = r.gerenteDistrito?.trim();
      if (!repMgr) return;
      const matched = gds.find(
        (g) =>
          g.nombre.toUpperCase() === repMgr.toUpperCase() ||
          (g.nombre.includes('RICARDO GUEVARA') && repMgr.includes('CENTRO VACANTE')) ||
          ((g.nombre.includes('ORIENTE') || g.nombre.includes('EI-LING')) &&
            (repMgr.includes('EI-LING') || repMgr.includes('ORIENTE')))
      );
      if (matched) {
        map[matched.nombre.trim()].push(r);
      } else {
        if (!map[repMgr]) map[repMgr] = [];
        map[repMgr].push(r);
      }
    });
    return map;
  }, [reps, gds]);

  // Filter managers based on selected region
  const filterManagers = (list: GerenteDistrito[]) => {
    return list.filter((gd) => {
      const matchesRegion =
        selectedRegion === 'all' ||
        gd.region?.trim().toUpperCase() === selectedRegion.toUpperCase();
      return matchesRegion;
    });
  };

  const filteredMedicaGds = useMemo(
    () => filterManagers(medicaGds),
    [medicaGds, selectedRegion]
  );
  const filteredComercialGds = useMemo(
    () => filterManagers(comercialGds),
    [comercialGds, selectedRegion]
  );

  // Render an organigrama branch alternating Blue and Green by team (Leader + their Representatives)
  const renderOrgChartBranch = (
    secondLeaderName: string,
    managers: GerenteDistrito[],
    branchType: 'medica' | 'comercial'
  ) => {
    const leaderNodeClass =
      branchType === 'medica' ? palette.leaderMedicaNode : palette.leaderComercialNode;

    return (
      <div className="flex flex-col items-center w-full max-w-full">
        {/* National Division Leader Pill Node */}
        <div
          className={`px-4 py-2 sm:px-8 sm:py-3.5 rounded-full min-w-[140px] sm:min-w-[220px] max-w-[240px] sm:max-w-[290px] text-center ${leaderNodeClass}`}
        >
          <span className="text-[11px] sm:text-sm font-extrabold tracking-tight block leading-snug">
            {secondLeaderName}
          </span>
        </div>

        {/* Vertical Stem from Leader down to Horizontal Branching Bar */}
        {managers.length > 0 && <div className={`w-0.5 h-3.5 sm:h-7 ${palette.connectorColor}`} />}

        {/* Manager Columns + Subordinate Vertical Chains (alternating Blue and Green by team) */}
        {managers.length > 0 ? (
          <div className="flex items-start justify-center w-full max-w-full">
            {managers.map((gd, colIdx) => {
              const teamReps = managerToReps[gd.nombre.trim()] || [];

              const isFirst = colIdx === 0;
              const isLast = colIdx === managers.length - 1;
              const isSingle = managers.length === 1;
              const gdActive = isGdActive(gd);

              // Alternar colores Azul y Verde por equipo (líder + sus representantes)
              const isBlueTeam = colIdx % 2 === 0;
              const teamTheme = isBlueTeam ? palette.blueTeam : palette.greenTeam;

              return (
                <div
                  key={gd.id}
                  className="flex flex-col items-center relative px-[2px] sm:px-1.5 lg:px-2.5 flex-1 min-w-0 max-w-[225px]"
                >
                  {/* Horizontal connector line across columns */}
                  {!isSingle && (
                    <div className="w-full flex items-center h-0.5">
                      <div
                        className={`w-1/2 h-0.5 ${
                          isFirst ? 'bg-transparent' : palette.connectorColor
                        }`}
                      />
                      <div
                        className={`w-1/2 h-0.5 ${
                          isLast ? 'bg-transparent' : palette.connectorColor
                        }`}
                      />
                    </div>
                  )}

                  {/* Vertical drop stem into Manager Box */}
                  <div className={`w-0.5 h-3 sm:h-6 ${teamTheme.teamConnector}`} />

                  {/* Manager / Coordinator Rectangular Node (Name Only) */}
                  <button
                    type="button"
                    onClick={() => onSelectGd(gd)}
                    className={`w-full min-h-[34px] sm:min-h-[54px] lg:min-h-[58px] px-1 py-1.5 sm:px-2.5 sm:py-2.5 lg:px-3.5 lg:py-3 rounded-md sm:rounded-xl flex items-center justify-center text-center transition-all cursor-pointer ${teamTheme.managerNode} ${
                      !gdActive ? 'opacity-75' : ''
                    }`}
                    title={`Ver ficha de ${gd.nombre}`}
                  >
                    <span className="text-[7.5px] xs:text-[8.5px] sm:text-[11px] lg:text-xs font-extrabold tracking-tight leading-[1.15] sm:leading-snug break-words w-full">
                      {gd.nombre}
                    </span>
                  </button>

                  {/* Vertical Chain of Collaborators (Representantes del mismo color de su líder) */}
                  {teamReps.map((rep) => {
                    const repActive = isRepActive(rep);

                    return (
                      <React.Fragment key={rep.id}>
                        {/* Vertical connector line between boxes */}
                        <div className={`w-0.5 h-2 sm:h-4 ${teamTheme.teamConnector}`} />

                        {/* Collaborator Rectangular Node (Name Only) */}
                        <button
                          type="button"
                          onClick={() => onSelectRep(rep)}
                          className={`w-full min-h-[30px] sm:min-h-[48px] lg:min-h-[52px] px-1 py-1 sm:px-2 sm:py-2 lg:px-3 lg:py-2.5 rounded-md sm:rounded-xl flex items-center justify-center text-center transition-all cursor-pointer ${teamTheme.repNode} ${
                            !repActive ? 'opacity-60' : ''
                          }`}
                          title={`Ver ficha de ${rep.nombre}`}
                        >
                          <span className="text-[7px] xs:text-[8px] sm:text-[11px] lg:text-xs font-semibold leading-[1.12] sm:leading-snug break-words w-full">
                            {rep.nombre}
                          </span>
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="bg-white/80 rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-500 text-xs mt-4">
            No se encontraron colaboradores con los filtros seleccionados.
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-3 sm:gap-5 w-full max-w-full overflow-x-hidden animate-in fade-in duration-200">
      {/* Header & Filter Card */}
      <div className="bg-white rounded-2xl sm:rounded-3xl p-3 sm:p-5 border border-[#EAE5E1] shadow-2xs flex flex-col gap-3.5 w-full">
        {/* Top Row: Title + Division Selector */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl theme-gradient-bg text-white flex items-center justify-center shadow-2xs shrink-0">
              <Network className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-[#1A1A1E] tracking-tight truncate">
                Organigrama de Colaboradores
              </h3>
              <p className="text-xs text-slate-500 font-medium truncate">
                Haz clic sobre cualquier líder o colaborador para consultar su ficha
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Division Selector */}
            <div className="grid grid-cols-3 sm:inline-flex p-1 bg-[#F8F4F2] rounded-xl sm:rounded-full border border-[#EAE5E1] w-full sm:w-auto">
              <button
                type="button"
                onClick={() => handleSelectDivision('medica')}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg sm:rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activeDivision === 'medica'
                    ? 'bg-[#0342D4] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#0342D4]'
                }`}
              >
                <Stethoscope className="w-3.5 h-3.5 shrink-0" />
                <span>Promoción Médica</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectDivision('comercial')}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg sm:rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activeDivision === 'comercial'
                    ? 'bg-[#0D9088] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-[#0D9088]'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>Comercial</span>
              </button>
              <button
                type="button"
                onClick={() => handleSelectDivision('all')}
                className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg sm:rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  activeDivision === 'all'
                    ? 'bg-[#1A1A1E] text-white shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" />
                <span>Ambas Divisiones</span>
              </button>
            </div>
          </div>
        </div>

        {/* Second Row: Region Filter Pills */}
        <div className="pt-2.5 border-t border-[#EAE5E1]/80 flex items-center justify-start gap-2 overflow-x-auto scrollbar-none">
          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none text-xs">
            <span className="text-slate-400 text-[11px] font-extrabold uppercase tracking-wider shrink-0 mr-0.5">
              Región:
            </span>
            <button
              type="button"
              onClick={() => setSelectedRegion('all')}
              className={`px-3 py-1.5 rounded-xl sm:rounded-full font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                selectedRegion === 'all'
                  ? 'bg-[#0342D4] text-white border-[#0342D4] shadow-2xs'
                  : 'bg-[#F8F4F2] text-slate-700 border-[#EAE5E1] hover:bg-slate-200/60'
              }`}
            >
              Todas
            </button>
            {availableRegions.map((reg) => (
              <button
                key={reg}
                type="button"
                onClick={() => setSelectedRegion(reg)}
                className={`px-3 py-1.5 rounded-xl sm:rounded-full font-bold transition-colors cursor-pointer shrink-0 whitespace-nowrap border ${
                  selectedRegion === reg
                    ? activeDivision === 'comercial'
                      ? 'bg-[#0D9088] text-white border-[#0A6E68] shadow-2xs'
                      : 'bg-blue-100 text-[#0342D4] border-blue-300 shadow-2xs'
                    : 'bg-[#F8F4F2] text-slate-700 border-[#EAE5E1] hover:bg-slate-200/60'
                }`}
              >
                {reg}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Soft Blue Organigrama Canvas (Fondo Azul Tenue) */}
      <div
        className={`rounded-2xl sm:rounded-3xl border p-2 sm:p-6 lg:p-10 overflow-x-hidden shadow-inner min-h-[420px] sm:min-h-[620px] transition-colors duration-200 ${palette.canvasBg}`}
      >
        <div className="w-full max-w-full mx-auto flex flex-col gap-8 sm:gap-14 pb-4 sm:pb-8">
          {/* Branch 1: Promoción Médica */}
          {(activeDivision === 'medica' || activeDivision === 'all') &&
            renderOrgChartBranch(
              'Isabel Medina',
              filteredMedicaGds,
              'medica'
            )}

          {/* Branch 2: Comercial & Trade Marketing */}
          {(activeDivision === 'comercial' || activeDivision === 'all') &&
            renderOrgChartBranch(
              'Juanita Hurtado',
              filteredComercialGds,
              'comercial'
            )}
        </div>
      </div>
    </div>
  );
};
