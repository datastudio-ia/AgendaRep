import React from 'react';
import {
  UserCheck,
  Briefcase,
  Compass,
  MapPin,
  MapPinOff,
  Pill,
  Sparkles,
  HeartPulse,
} from 'lucide-react';
import { ActiveTab } from '../types/contact';

interface MetricStripProps {
  activeTab?: ActiveTab;
  countComercial?: number;
  countVisitaMedica?: number;
  countGerentesDistrito?: number;
  countCoordinadores?: number;
  countLaSante?: number;
  countPharmetique?: number;
  countOtc?: number;
  countRegiones?: number;
  countRegionesCubiertas?: number;
  countRegionesSinReps?: number;
}

export const MetricStrip: React.FC<MetricStripProps> = ({
  activeTab,
  countComercial = 19,
  countVisitaMedica = 64,
  countLaSante = 29,
  countPharmetique = 52,
  countOtc = 2,
  countRegiones = 7,
  countRegionesCubiertas = 15,
  countRegionesSinReps = 9,
}) => {
  if (activeTab === 'map') {
    const mapMetrics = [
      {
        label: 'Nro de Regiones',
        value: countRegiones,
        icon: <Compass className="w-5 h-5" strokeWidth={1.9} />,
        iconBg: 'bg-blue-100/80 text-blue-600',
      },
      {
        label: 'Estados con Cobertura',
        value: countRegionesCubiertas,
        icon: <MapPin className="w-5 h-5" strokeWidth={1.9} />,
        iconBg: 'bg-emerald-100/80 text-emerald-600',
      },
      {
        label: 'Sin Representantes Base',
        value: countRegionesSinReps,
        icon: <MapPinOff className="w-5 h-5" strokeWidth={1.9} />,
        iconBg: 'bg-amber-100/80 text-amber-600',
      },
    ];

    return (
      <div className="w-full max-w-full md:max-w-[1440px] mx-auto px-2.5 sm:px-6 lg:px-8 pt-1.5 sm:pt-3 pb-0.5">
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_12px_rgba(15,23,42,0.04)] px-3 sm:px-6 py-2.5 sm:py-3.5 w-full select-none">
          <div className="flex sm:grid sm:grid-cols-3 items-center overflow-x-auto sm:overflow-visible scrollbar-none divide-x divide-slate-100">
            {mapMetrics.map((metric, idx) => (
              <div
                key={metric.label}
                className={`flex items-center gap-3 sm:gap-3.5 shrink-0 sm:shrink min-w-0 ${
                  idx === 0
                    ? 'pr-4 sm:pr-6'
                    : idx === mapMetrics.length - 1
                    ? 'pl-4 sm:pl-6'
                    : 'px-4 sm:px-6'
                }`}
              >
                <div
                  className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${metric.iconBg}`}
                >
                  {metric.icon}
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[0.6875rem] sm:text-[0.8125rem] font-medium text-slate-500 leading-snug truncate">
                    {metric.label}
                  </span>
                  <span className="text-lg sm:text-[1.375rem] font-bold text-[#1A1A1E] tracking-tight leading-tight tabular-nums">
                    {metric.value}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  const metrics = [
    {
      label: 'Reps Comerciales',
      value: countComercial,
      icon: <Briefcase className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.9} />,
      iconBg: 'bg-emerald-100/75 text-emerald-600',
    },
    {
      label: 'Visita Médica',
      value: countVisitaMedica,
      icon: <UserCheck className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.9} />,
      iconBg: 'bg-purple-100/75 text-purple-600',
    },
    {
      label: 'La Santé',
      value: countLaSante,
      icon: <Pill className="w-4 h-4 sm:w-5 sm:h-5 -rotate-45" strokeWidth={1.9} />,
      iconBg: 'bg-blue-100/75 text-blue-600',
    },
    {
      label: 'Pharmetique',
      value: countPharmetique,
      icon: <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.9} />,
      iconBg: 'bg-amber-100/75 text-amber-600',
    },
    {
      label: 'OTC',
      value: countOtc,
      icon: <HeartPulse className="w-4 h-4 sm:w-5 sm:h-5" strokeWidth={1.9} />,
      iconBg: 'bg-rose-100/75 text-rose-600',
    },
  ];

  return (
    <div className="w-full max-w-full md:max-w-[1440px] mx-auto px-2.5 sm:px-6 lg:px-8 pt-1.5 sm:pt-3 pb-0.5">
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_2px_12px_rgba(15,23,42,0.04)] px-3 sm:px-6 py-2.5 sm:py-4 w-full select-none">
        <div className="flex lg:grid lg:grid-cols-5 items-center overflow-x-auto lg:overflow-visible scrollbar-none divide-x divide-slate-100">
          {metrics.map((metric, idx) => (
            <div
              key={metric.label}
              className={`flex items-center gap-3 sm:gap-3.5 shrink-0 lg:shrink min-w-0 ${
                idx === 0
                  ? 'pr-4 sm:pr-5 lg:pr-6'
                  : idx === metrics.length - 1
                  ? 'pl-4 sm:pl-5 lg:pl-6'
                  : 'px-4 sm:px-5 lg:px-6'
              }`}
            >
              <div
                className={`w-9 h-9 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ${metric.iconBg}`}
              >
                {metric.icon}
              </div>
              <div className="flex flex-col min-w-0">
                <span className="text-[0.6875rem] sm:text-[0.8125rem] font-medium text-slate-500 leading-snug whitespace-nowrap truncate">
                  {metric.label}
                </span>
                <span className="text-lg sm:text-[1.375rem] font-bold text-[#1A1A1E] tracking-tight leading-tight tabular-nums">
                  {metric.value}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
