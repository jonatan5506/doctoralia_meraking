"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { 
  searchDoctors, 
  getFilterOptions, 
  DoctorResult,
  FilterOptions
} from "../actions";
import { 
  Search, 
  MapPin, 
  Phone, 
  Compass, 
  Terminal,
  Loader2, 
  RefreshCw, 
  Check, 
  ShieldCheck, 
  ChevronDown
} from "lucide-react";

interface LeafletMap {
  setView: (center: [number, number], zoom: number) => LeafletMap;
  remove: () => void;
}

interface LeafletMarker {
  addTo: (map: LeafletMap) => LeafletMarker;
  bindPopup: (content: string) => LeafletMarker;
}

interface LeafletTileLayer {
  addTo: (map: LeafletMap) => LeafletTileLayer;
}

interface LeafletGlobal {
  map: (id: string) => LeafletMap;
  divIcon: (options: { html: string; className: string; iconSize: [number, number]; iconAnchor: [number, number]; popupAnchor: [number, number] }) => unknown;
  marker: (latlng: [number, number], options?: { icon: unknown }) => LeafletMarker;
  tileLayer: (url: string, options?: { attribution: string }) => LeafletTileLayer;
}

export default function Home() {
  // Search & Filters State
  const [filters, setFilters] = useState({
    specialty: "",
    city: "",
    name: "",
    insurance: "",
    radius: 10, // default 10km
  });

  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locPermission, setLocPermission] = useState<"idle" | "loading" | "granted" | "denied">("idle");
  
  // Data State
  const [doctors, setDoctors] = useState<DoctorResult[]>([]);
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    specialties: [],
    cities: [],
    insurances: []
  });
  const [loading, setLoading] = useState(true);

  // Autocomplete Dropdown States
  const [showSpecDropdown, setShowSpecDropdown] = useState(false);
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const [showInsDropdown, setShowInsDropdown] = useState(false);

  // Leaflet Scripts loading state
  const [leafletLoaded, setLeafletLoaded] = useState(false);

  // Refs for closing dropdowns & map initialization
  const specRef = useRef<HTMLDivElement>(null);
  const cityRef = useRef<HTMLDivElement>(null);
  const insRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<LeafletMap | null>(null);

  // Pagination & Load more states
  const LIMIT = 12;
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [allDoctorsForMap, setAllDoctorsForMap] = useState<DoctorResult[]>([]);
  const [totalDoctors, setTotalDoctors] = useState(0);

  // Flag to check if we should display the map layout (when (city filter is selected OR geolocation is active) AND specialty filter is selected)
  const showMapLayout = !!((filters.city || userCoords) && filters.specialty);

  // Load initial options, data and inject Leaflet Assets dynamically
  useEffect(() => {
    fetchOptionsAndData();

    // Inject Leaflet CSS
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
    document.head.appendChild(link);

    // Inject Leaflet JS
    const script = document.createElement("script");
    script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    script.async = true;
    script.onload = () => {
      setLeafletLoaded(true);
    };
    document.head.appendChild(script);

    // Event listener to close dropdowns when clicking outside
    function handleClickOutside(event: MouseEvent) {
      if (specRef.current && !specRef.current.contains(event.target as Node)) {
        setShowSpecDropdown(false);
      }
      if (cityRef.current && !cityRef.current.contains(event.target as Node)) {
        setShowCityDropdown(false);
      }
      if (insRef.current && !insRef.current.contains(event.target as Node)) {
        setShowInsDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.head.removeChild(link);
      document.head.removeChild(script);
    };
  }, []);

  // Map Initialization and Update Effect
  useEffect(() => {
    if (!leafletLoaded || !showMapLayout) {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
      return;
    }

    const L = (window as unknown as { L?: LeafletGlobal }).L;
    if (!L) return;

    const mapContainer = document.getElementById("map-container");
    if (!mapContainer) return;

    const doctorsSource = showMapLayout ? allDoctorsForMap : doctors;
    const doctorsWithCoords = doctorsSource.filter(d => d.latitude !== 0 && d.longitude !== 0);
    
    // Determine Center coordinates
    let centerLat = -25.4284;
    let centerLng = -49.2733; // Default Curitiba
    
    if (doctorsWithCoords.length > 0) {
      centerLat = doctorsWithCoords.reduce((acc, c) => acc + c.latitude, 0) / doctorsWithCoords.length;
      centerLng = doctorsWithCoords.reduce((acc, c) => acc + c.longitude, 0) / doctorsWithCoords.length;
    }

    // Initialize or reset map instance
    if (mapInstanceRef.current) {
      mapInstanceRef.current.remove();
    }

    const map = L.map("map-container").setView([centerLat, centerLng], 12);
    mapInstanceRef.current = map;

    // Use clean OpenStreetMap tile layers
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://openstreetmap.org">OpenStreetMap</a>'
    }).addTo(map);

    // Custom SVG Marker Icon using branding primary blue (#005CFF)
    const svgIcon = L.divIcon({
      html: `
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M12 2C8.13 2 5 5.13 5 9C5 14.25 12 22 12 22C12 22 19 14.25 19 9C19 5.13 15.87 2 12 2ZM12 11.5C10.62 11.5 9.5 10.38 9.5 9C9.5 7.62 10.62 6.5 12 6.5C13.38 6.5 14.5 7.62 14.5 9C14.5 10.38 13.38 11.5 12 11.5Z" fill="#005CFF" stroke="white" stroke-width="1.5"/>
        </svg>
      `,
      className: "custom-leaflet-icon",
      iconSize: [28, 28],
      iconAnchor: [14, 28],
      popupAnchor: [0, -28]
    });

    // Populate markers on the map
    doctorsWithCoords.forEach((doc) => {
      const marker = L.marker([doc.latitude, doc.longitude], { icon: svgIcon }).addTo(map);
      
      const hasWa = doc.whatsapp && doc.whatsapp !== "S/N";
      const waText = encodeURIComponent(
        `Olá Doutor(a) ${doc.nome}, vi seu contato no portal da Carteira de Saúde e gostaria de agendar uma consulta.`
      );
      const waUrl = `https://wa.me/${doc.whatsapp}?text=${waText}`;

      const popupHtml = `
        <div style="font-family: inherit; font-size: 13px; color: #334155; max-width: 200px;">
          <h4 style="margin: 0 0 4px 0; font-size: 14px; font-weight: 700; color: #2B3990;">${doc.nome}</h4>
          <p style="margin: 0 0 4px 0; font-size: 11px; font-weight: 600; color: #005CFF; background-color: #eff6ff; padding: 2px 6px; border-radius: 4px; display: inline-block;">
            ${doc.especialidade}
          </p>
          <p style="margin: 4px 0; font-size: 11px; font-weight: 500; color: #64748b;">${doc.numeroDoConselho}</p>
          <p style="margin: 0 0 8px 0; font-size: 11px; line-height: 1.3; font-weight: 500;">${doc.logradouro}</p>
          ${hasWa ? `
            <a href="${waUrl}" target="_blank" style="display: block; text-align: center; background-color: #005CFF; color: white; padding: 6px 12px; border-radius: 6px; font-size: 11px; text-decoration: none; font-weight: 700; transition: background-color 0.2s;">
              Agendar WhatsApp
            </a>
          ` : `
            <div style="text-align: center; background-color: #cbd5e1; color: #475569; padding: 6px 12px; border-radius: 6px; font-size: 11px; font-weight: 700;">
              WhatsApp Indisponível
            </div>
          `}
        </div>
      `;
      marker.bindPopup(popupHtml);
    });

  }, [leafletLoaded, doctors, allDoctorsForMap, showMapLayout]);

  // Main search effect and pagination reset
  useEffect(() => {
    setPage(1);
    executeSearch(1, true);
  }, [filters, userCoords]);

  async function executeSearch(pageNumber: number, isReset: boolean) {
    if (isReset) {
      setLoading(true);
    } else {
      setLoadingMore(true);
    }

    const isMapActive = !!((filters.city || userCoords) && filters.specialty);

    try {
      if (isMapActive) {
        // If map is active, we fetch ALL doctors matching filters for the map,
        // and handle pagination client-side.
        if (isReset) {
          const { results: docs, totalCount } = await searchDoctors({
            specialty: filters.specialty,
            city: filters.city,
            name: filters.name,
            insurance: filters.insurance,
            userLat: userCoords?.lat,
            userLng: userCoords?.lng,
            radius: userCoords ? filters.radius : undefined
          });
          setAllDoctorsForMap(docs);
          setDoctors(docs.slice(0, LIMIT));
          setTotalDoctors(totalCount);
          setHasMore(docs.length > LIMIT);
        } else {
          const newLimit = pageNumber * LIMIT;
          setDoctors(allDoctorsForMap.slice(0, newLimit));
          setHasMore(allDoctorsForMap.length > newLimit);
        }
      } else {
        // If map is not active, we fetch paginated from database
        const { results: docs, totalCount } = await searchDoctors({
          specialty: filters.specialty,
          city: filters.city,
          name: filters.name,
          insurance: filters.insurance,
          userLat: undefined,
          userLng: undefined,
          radius: undefined,
          limit: LIMIT,
          page: pageNumber
        });

        if (isReset) {
          setDoctors(docs);
          setTotalDoctors(totalCount);
          setHasMore(docs.length === LIMIT);
        } else {
          setDoctors((prev) => [...prev, ...docs]);
          setHasMore(docs.length === LIMIT);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }

  async function fetchOptionsAndData() {
    try {
      const opts = await getFilterOptions();
      setFilterOptions(opts);
    } catch (e) {
      console.error(e);
    }
  }

  async function loadMoreDoctors() {
    if (loading || loadingMore || !hasMore) return;
    const nextPage = page + 1;
    setPage(nextPage);
    await executeSearch(nextPage, false);
  }

  // HTML5 Geolocation helper
  function handleUseLocation() {
    if (!navigator.geolocation) {
      alert("Seu navegador não suporta geolocalização.");
      return;
    }

    setLocPermission("loading");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUserCoords({
          lat: position.coords.latitude,
          lng: position.coords.longitude
        });
        setLocPermission("granted");
      },
      (error) => {
        console.error(error);
        setLocPermission("denied");
        alert("Não foi possível acessar sua localização. Verifique as permissões de seu navegador.");
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  // Clear current location usage

  // Clear current location usage
  function clearLocation() {
    setUserCoords(null);
    setLocPermission("idle");
  }

  // Filter lists for autocomplete (limited to 30 items for high performance)
  const filteredSpecs = filterOptions.specialties
    .filter(s => s.toLowerCase().includes(filters.specialty.toLowerCase()))
    .slice(0, 30);
  const filteredCities = filterOptions.cities
    .filter(c => c.toLowerCase().includes(filters.city.toLowerCase()))
    .slice(0, 30);
  const filteredInsurances = filterOptions.insurances
    .filter(i => i.toLowerCase().includes(filters.insurance.toLowerCase()))
    .slice(0, 30);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800 flex flex-col font-sans">
      
      {/* Header (Carteira de Saúde) */}
      <header className="bg-white border-b border-slate-100 sticky top-0 z-40 shadow-sm transition-all duration-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-12 sm:h-12 bg-gradient-to-tr from-[#005CFF] to-[#2B3990] rounded-xl flex items-center justify-center text-white shadow-md shadow-blue-200">
              <Compass className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <span className="text-xl sm:text-2xl font-bold tracking-tight bg-gradient-to-r from-[#005CFF] to-[#2B3990] bg-clip-text text-transparent">
                Carteira de Saúde
              </span>
              <span className="hidden sm:block text-xs font-semibold text-[#005CFF] tracking-wider uppercase ml-0.5">
                Portal de Busca Médica
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/"
              className="flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all bg-[#005CFF] text-white shadow-md shadow-blue-100"
            >
              <Compass className="w-4 h-4" />
              <span>Médicos</span>
            </Link>

            <Link
              href="/scraper"
              className="flex items-center gap-1.5 px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl text-xs sm:text-sm font-bold transition-all bg-slate-50 text-slate-600 hover:bg-slate-100 border border-slate-200"
            >
              <Terminal className="w-4 h-4" />
              <span>Coleta (Scraper)</span>
            </Link>
          </div>
        </div>
      </header>

      {/* H      {/* Hero Section */}
      <section className="bg-gradient-to-br from-[#2B3990] via-[#2B3990]/95 to-[#005CFF] text-white py-10 sm:py-14 px-4 shadow-inner relative overflow-hidden">
        {/* Decorative background shapes */}
        <div className="absolute top-0 right-0 w-80 h-80 bg-white/5 rounded-full blur-2xl transform translate-x-20 -translate-y-20 pointer-events-none"></div>
        <div className="absolute -bottom-10 left-0 w-96 h-96 bg-[#005CFF]/10 rounded-full blur-3xl pointer-events-none"></div>

        <div className="max-w-4xl mx-auto text-center relative z-10">
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight mb-4 drop-shadow-sm">
            Encontre o Médico Certo Perto de Você
          </h1>
          <p className="text-blue-50 text-base sm:text-lg lg:text-xl max-w-2xl mx-auto font-light leading-relaxed">
            Busque especialistas médicos validados na sua região. Calcule distâncias exatas, confira convênios e agende via WhatsApp.
          </p>
        </div>
      </section>

      {/* Main Search Panel */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 -mt-6 sm:-mt-8 relative z-20">

        {/* Filters Card */}
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-md p-6 mb-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4 items-end">
            
            {/* Specialty filter with Autocomplete */}
            <div ref={specRef} className="relative">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                Especialidade
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={filters.specialty}
                  onChange={(e) => {
                    setFilters({ ...filters, specialty: e.target.value });
                    setShowSpecDropdown(true);
                  }}
                  onFocus={() => setShowSpecDropdown(true)}
                  placeholder="Busque por Especialidade..."
                  className="w-full pl-3 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all"
                />
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
              </div>
              {showSpecDropdown && filteredSpecs.length > 0 && (
                <ul className="absolute z-30 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto py-1 text-sm text-slate-700">
                  {filteredSpecs.map((s) => (
                    <li
                      key={s}
                      onClick={() => {
                        setFilters({ ...filters, specialty: s });
                        setShowSpecDropdown(false);
                      }}
                      className="px-4 py-2 hover:bg-blue-50 hover:text-[#005CFF] cursor-pointer flex items-center justify-between"
                    >
                      {s}
                      {filters.specialty === s && <Check className="w-4 h-4 text-[#005CFF]" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* City filter with Autocomplete */}
            <div ref={cityRef} className="relative">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                Cidade / Estado
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={filters.city}
                  onChange={(e) => {
                    setFilters({ ...filters, city: e.target.value });
                    setShowCityDropdown(true);
                  }}
                  onFocus={() => setShowCityDropdown(true)}
                  placeholder="Ex: Curitiba, PR"
                  className="w-full pl-3 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all"
                />
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
              </div>
              {showCityDropdown && filteredCities.length > 0 && (
                <ul className="absolute z-30 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto py-1 text-sm text-slate-700">
                  {filteredCities.map((c) => (
                    <li
                      key={c}
                      onClick={() => {
                        setFilters({ ...filters, city: c });
                        setShowCityDropdown(false);
                      }}
                      className="px-4 py-2 hover:bg-blue-50 hover:text-[#005CFF] cursor-pointer flex items-center justify-between"
                    >
                      {c}
                      {filters.city === c && <Check className="w-4 h-4 text-[#005CFF]" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Name Similarity Search */}
            {filters.city && (
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                  <Search className="w-3.5 h-3.5 text-slate-400" />
                  Nome do Médico
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={filters.name}
                    onChange={(e) => setFilters({ ...filters, name: e.target.value })}
                    placeholder="Nome ou similaridade..."
                    className="w-full pl-3 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all"
                  />
                </div>
              </div>
            )}

            {/* Insurance filter with Autocomplete */}
            <div ref={insRef} className="relative">
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
                Convênio Atendido
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={filters.insurance}
                  onChange={(e) => {
                    setFilters({ ...filters, insurance: e.target.value });
                    setShowInsDropdown(true);
                  }}
                  onFocus={() => setShowInsDropdown(true)}
                  placeholder="Ex: Unimed, Bradesco..."
                  className="w-full pl-3 pr-8 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all"
                />
                <ChevronDown className="w-4 h-4 text-slate-400 absolute right-3 top-3.5 pointer-events-none" />
              </div>
              {showInsDropdown && filteredInsurances.length > 0 && (
                <ul className="absolute z-30 w-full mt-1 bg-white border border-slate-200 rounded-xl shadow-lg max-h-52 overflow-y-auto py-1 text-sm text-slate-700">
                  {filteredInsurances.map((i) => (
                    <li
                      key={i}
                      onClick={() => {
                        setFilters({ ...filters, insurance: i });
                        setShowInsDropdown(false);
                      }}
                      className="px-4 py-2 hover:bg-blue-50 hover:text-[#005CFF] cursor-pointer flex items-center justify-between"
                    >
                      {i}
                      {filters.insurance === i && <Check className="w-4 h-4 text-[#005CFF]" />}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Distance / Location Radius */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1">
                  <Compass className="w-3.5 h-3.5 text-slate-400" />
                  Raio de Distância
                </label>
                {userCoords && (
                  <button 
                    onClick={clearLocation}
                    className="text-[10px] text-red-500 font-bold hover:underline"
                  >
                    Desativar
                  </button>
                )}
              </div>
              
              {!userCoords ? (
                <button
                  type="button"
                  onClick={handleUseLocation}
                  disabled={locPermission === "loading"}
                  className="w-full py-2.5 px-4 bg-blue-50 border border-blue-200 text-[#005CFF] rounded-xl text-sm font-semibold hover:bg-blue-100/60 active:bg-blue-200 shadow-sm shadow-blue-50 transition-all flex items-center justify-center gap-2"
                >
                  {locPermission === "loading" ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Obtendo GPS...
                    </>
                  ) : (
                    <>
                      <MapPin className="w-4 h-4" />
                      Proximidade GPS
                    </>
                  )}
                </button>
              ) : (
                <div className="flex gap-2">
                  <select
                    value={filters.radius}
                    onChange={(e) => setFilters({ ...filters, radius: parseInt(e.target.value) })}
                    className="flex-1 px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#005CFF] focus:border-[#005CFF] transition-all text-slate-800 font-medium"
                  >
                    <option value={5}>Até 5 km</option>
                    <option value={10}>Até 10 km</option>
                    <option value={25}>Até 25 km</option>
                    <option value={50}>Até 50 km</option>
                  </select>
                  <div className="px-3 py-2.5 bg-blue-50 text-[#005CFF] border border-blue-200/50 rounded-xl text-xs flex items-center justify-center font-bold">
                    GPS ON
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* Filter Reset Button */}
          {(filters.specialty || filters.city || filters.name || filters.insurance || userCoords) && (
            <div className="flex justify-end mt-4">
              <button
                onClick={() => {
                  setFilters({ specialty: "", city: "", name: "", insurance: "", radius: 10 });
                  clearLocation();
                }}
                className="text-xs font-semibold text-slate-500 hover:text-slate-900 transition-colors flex items-center gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                Limpar todos os filtros
              </button>
            </div>
          )}
        </div>

        {/* Results Info Section */}
        <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <h2 className="text-xl font-extrabold text-[#2B3990] flex items-center gap-2">
            Profissionais de Saúde
            <span className="px-2.5 py-0.5 bg-blue-50 text-[#005CFF] border border-blue-200/50 rounded-full text-xs font-semibold">
              Total de médicos: {totalDoctors}
            </span>
          </h2>
          {userCoords && (
            <span className="text-xs font-semibold text-[#005CFF] bg-blue-50 px-3 py-1 rounded-full border border-blue-200/40">
              Ordenado por distância de sua localização atual
            </span>
          )}
        </div>

        {/* Outer Split Container for Results & Map */}
        <div className="flex flex-col lg:flex-row gap-8 items-start">
          
          {/* Left Column: Doctor Listings */}
          <div className={`w-full ${showMapLayout ? "lg:w-7/12" : "w-full"}`}>
            {loading ? (
              <div className="flex flex-col items-center justify-center py-20">
                <Loader2 className="w-10 h-10 text-[#005CFF] animate-spin mb-4" />
                <p className="text-slate-500 text-sm font-medium">Buscando profissionais de saúde...</p>
              </div>
            ) : doctors.length === 0 ? (
              <div className="bg-white border border-slate-200/80 rounded-2xl p-12 text-center shadow-sm">
                <Compass className="w-12 h-12 text-slate-300 mx-auto mb-4" />
                <h3 className="text-lg font-bold text-slate-800">Nenhum médico encontrado</h3>
                <p className="text-slate-500 text-sm mt-1 max-w-md mx-auto leading-relaxed">
                  Tente redefinir os termos de sua busca ou dispare uma nova coleta no Doctoralia usando o painel superior.
                </p>
              </div>
            ) : (
              <>
                <div className={`grid grid-cols-1 ${showMapLayout ? "sm:grid-cols-1 md:grid-cols-2" : "sm:grid-cols-1 md:grid-cols-2 lg:grid-cols-3"} gap-6`}>
                {doctors.map((doctor) => {
                  // Prepare WhatsApp pre-filled CTA
                  const waText = encodeURIComponent(
                    `Olá Doutor(a) ${doctor.nome}, vi seu contato no portal da Carteira de Saúde e gostaria de agendar uma consulta.`
                  );
                  const waUrl = `https://wa.me/${doctor.whatsapp}?text=${waText}`;

                  return (
                    <div 
                      key={doctor.id} 
                      className="bg-white rounded-2xl border border-slate-100 shadow-md hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between overflow-hidden"
                    >
                      <div className="p-6">
                        {/* Header info */}
                        <div className="flex gap-4">
                          {/* Avatar */}
                          <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-slate-50 border border-slate-100 flex-shrink-0 flex items-center justify-center">
                            <img
                              src={
                                doctor.slugFoto && doctor.slugFoto !== "placeholder.jpg" && doctor.slugFoto !== "default.png"
                                  ? (doctor.slugFoto.startsWith("http://") || doctor.slugFoto.startsWith("https://")
                                      ? doctor.slugFoto
                                      : `https://carteira-de-saude.b-cdn.net/medicos_doctoralia/${doctor.slugFoto}`)
                                  : `https://carteira-de-saude.b-cdn.net/medicos_doctoralia/default.png`
                              }
                              alt={doctor.nome}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                const currentSrc = e.currentTarget.src;
                                const defaultPlaceholder = "https://carteira-de-saude.b-cdn.net/medicos_doctoralia/default.png";
                                
                                if (doctor.slugFoto && !doctor.slugFoto.startsWith("http") && currentSrc.includes("b-cdn.net") && !currentSrc.includes("default.png")) {
                                  e.currentTarget.src = `/doctors/${doctor.slugFoto}`;
                                } else if (currentSrc !== defaultPlaceholder) {
                                  e.currentTarget.src = defaultPlaceholder;
                                }
                              }}
                            />
                          </div>

                          {/* Name, Spec, CRM */}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 mb-1">
                              <span className="text-[10px] uppercase font-extrabold tracking-wider bg-blue-50 text-[#005CFF] px-2 py-0.5 rounded-full border border-blue-200/30">
                                {doctor.especialidade}
                              </span>
                            </div>
                            <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug truncate hover:text-[#005CFF] transition-colors">
                              {doctor.nome}
                            </h3>
                            <p className="text-xs text-slate-500 font-semibold mt-1">
                              {doctor.numeroDoConselho}
                            </p>
                          </div>
                        </div>

                        {/* Address details */}
                        <div className="mt-4 pt-4 border-t border-slate-100 space-y-2">
                          <div className="flex items-start gap-2">
                            <MapPin className="w-4 h-4 text-slate-400 mt-0.5 flex-shrink-0" />
                            <div className="min-w-0">
                              <p className="text-xs text-slate-700 leading-relaxed break-words font-medium">
                                {doctor.logradouro}
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {doctor.municipio}, {doctor.uf}
                              </p>
                            </div>
                          </div>

                          {/* Distance relative badge */}
                          {doctor.distanceKm !== undefined && (
                            <div className="flex items-center gap-1.5 text-xs font-bold text-[#005CFF] bg-blue-50/50 w-max px-2.5 py-1 rounded-lg border border-blue-200/30 ml-6">
                              <Compass className="w-3.5 h-3.5" />
                              A {doctor.distanceKm} km de você
                            </div>
                          )}
                        </div>

                        {/* Insurance Badges */}
                        <div className="mt-4">
                          <h4 className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                            Convênios Aceitos
                          </h4>
                          <div className="flex flex-wrap gap-1.5">
                            {doctor.convenios.map((c, idx) => (
                              <span
                                key={idx}
                                className="text-[10px] font-semibold bg-slate-100/80 text-slate-600 border border-slate-200/50 px-2.5 py-0.5 rounded-full"
                              >
                                {c}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>

                      {/* Actions (CTA Button) */}
                      <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex gap-2">
                        {doctor.whatsapp && doctor.whatsapp !== "S/N" ? (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex-1 py-2.5 px-4 bg-[#005CFF] hover:bg-[#005CFF]/90 text-white rounded-xl text-sm font-bold flex items-center justify-center gap-2 shadow-sm transition-all hover:shadow-blue-100 active:scale-[0.98]"
                          >
                            <Phone className="w-4 h-4 fill-white" />
                            Contato via WhatsApp
                          </a>
                        ) : (
                          <div className="flex-1 py-2.5 px-4 bg-slate-200 text-slate-500 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-not-allowed">
                            <Phone className="w-4 h-4" />
                            WhatsApp indisponível
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Load More Button */}
              {hasMore && (
                <div className="mt-8 flex justify-center pb-4">
                  <button
                    onClick={loadMoreDoctors}
                    disabled={loadingMore}
                    className="px-6 py-3 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-slate-300 disabled:opacity-50 rounded-xl font-semibold shadow-sm transition-all flex items-center gap-2 active:scale-[0.98] cursor-pointer"
                  >
                    {loadingMore ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-slate-500" />
                        <span>Carregando...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw className="w-4 h-4 text-slate-500" />
                        <span>Carregar Mais</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </>
          )}
          </div>

          {/* Right Column: Sticky Map (Visible when filters are active) */}
          {showMapLayout && (
            <div className="w-full lg:w-5/12 lg:sticky lg:top-24 h-[450px] lg:h-[580px] bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-md z-10">
              <div id="map-container" className="w-full h-full" style={{ minHeight: "100%" }} />
            </div>
          )}

        </div>


      </main>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-100 mt-12 py-8 text-center text-xs text-slate-400">
        <div className="max-w-7xl mx-auto px-4">
          <p>© {new Date().getFullYear()} Carteira de Saúde. Todos os direitos reservados.</p>
          <p className="mt-1">
            Plataforma desenvolvida para auxílio de busca de profissionais cadastrados. Dados obtidos via Doctoralia Brasil.
          </p>
        </div>
      </footer>

    </div>
  );
}
