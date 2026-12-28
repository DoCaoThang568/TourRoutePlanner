"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, MapPin, Plus, Search, X } from "lucide-react";
import type { PlaceSearchResult } from "@/types/trip";

interface SearchBarProps {
  biasLat?: number;
  biasLon?: number;
  onSelectPlace: (place: PlaceSearchResult) => void;
}

export default function SearchBar({ biasLat, biasLon, onSelectPlace }: SearchBarProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const abortRef = useRef<AbortController | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function handleOutside(ev: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  async function runSearch(term: string, allowNominatimFallback: boolean) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    const params = new URLSearchParams({ q: term });
    if (biasLat !== undefined && biasLon !== undefined) {
      params.set("lat", biasLat.toFixed(4));
      params.set("lon", biasLon.toFixed(4));
    }
    if (allowNominatimFallback) {
      params.set("fallback", "nominatim");
    }

    try {
      const res = await fetch(`/api/geocode?${params.toString()}`, {
        signal: controller.signal,
      });
      const data = (await res.json()) as {
        results?: PlaceSearchResult[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || "Không tìm thấy địa điểm.");
        setResults([]);
        setOpen(true);
        return;
      }
      setResults(data.results ?? []);
      setActiveIndex(-1);
      setOpen(true);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError("Lỗi kết nối tìm kiếm.");
      setOpen(true);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      abortRef.current?.abort();
      return;
    }

    const timer = setTimeout(() => {
      // Autocomplete strictly uses Photon (never Nominatim per keystroke)
      void runSearch(trimmed, false);
    }, 350);

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, biasLat, biasLon]);

  function pick(place: PlaceSearchResult) {
    onSelectPlace(place);
    setQuery("");
    setResults([]);
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-3 h-4 w-4 text-fg-muted" />
        <input
          id="place-search"
          name="placeSearch"
          type="text"
          value={query}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            if (val.trim().length < 2) {
              abortRef.current?.abort();
              setResults([]);
              setError(null);
              setOpen(false);
              setLoading(false);
            }
          }}
          onFocus={() => {
            if (results.length > 0 || error) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActiveIndex((prev) => Math.min(results.length - 1, prev + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActiveIndex((prev) => Math.max(0, prev - 1));
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (activeIndex >= 0 && results[activeIndex]) {
                pick(results[activeIndex]!);
              } else if (query.trim().length >= 2) {
                void runSearch(query.trim(), true);
              }
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          placeholder="Tìm quán ăn, địa danh, khách sạn..."
          aria-label="Tìm kiếm địa điểm"
          className="h-10 w-full rounded-xl border border-border bg-bg pr-9 pl-9 text-sm text-fg placeholder:text-fg-muted focus:border-accent focus:ring-2 focus:ring-accent/25 focus:outline-none"
        />
        {loading && (
          <Loader2 className="absolute right-3 h-4 w-4 animate-spin text-accent" />
        )}
        {!loading && query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setResults([]);
              setOpen(false);
            }}
            aria-label="Xóa từ khóa"
            className="absolute right-2.5 cursor-pointer rounded-full p-0.5 text-fg-muted hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute z-40 mt-1.5 max-h-72 w-full overflow-y-auto rounded-xl border border-border bg-surface p-1.5 shadow-lg">
          {error && (
            <p className="px-3 py-2 text-xs text-danger">{error}</p>
          )}
          {!error && results.length === 0 && !loading && (
            <div className="px-3 py-2 text-xs text-fg-muted">
              Không có gợi ý nhanh. Nhấn <span className="font-semibold">Enter</span> để tìm chính xác bằng Nominatim.
            </div>
          )}
          {results.map((item, idx) => (
            <button
              key={`${item.placeId}-${idx}`}
              type="button"
              onClick={() => pick(item)}
              className={`flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                idx === activeIndex ? "bg-surface-muted" : "hover:bg-surface-muted"
              }`}
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-fg">{item.name}</p>
                {item.address && (
                  <p className="truncate text-xs text-fg-muted">{item.address}</p>
                )}
              </div>
              <Plus className="mt-1 h-4 w-4 shrink-0 text-primary" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
