'use client';

import React, { useState, useEffect, useCallback, useMemo, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import HeroBanner from '@/components/HeroBanner';
import FilterBar from '@/components/FilterBar';
import ItemCard, { ItemMlMeta } from '@/components/ItemCard';
import { Item } from '@/types';
import { PackageOpen, RotateCcw, Sparkles, Brain } from 'lucide-react';
import {
  AdaptiveUserProfile,
  extractTokens,
  rankItemsAdaptively,
} from '@/lib/adaptiveMlEngine';
import {
  getClientMlProfile,
  recordMlSignal,
  resetClientMlProfile,
} from '@/lib/mlClient';

function ExploreContent() {
  const searchParams = useSearchParams();

  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters state
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [category, setCategory] = useState(searchParams.get('category') || 'all');
  const [listingType, setListingType] = useState(searchParams.get('type') || 'all');
  const [condition, setCondition] = useState('all');
  const [sort, setSort] = useState('adaptive');
  const [university, setUniversity] = useState(searchParams.get('university') || '');
  const [mlProfile, setMlProfile] = useState<AdaptiveUserProfile | null>(null);

  useEffect(() => {
    setMlProfile(getClientMlProfile());
  }, []);

  useEffect(() => {
    const uni = searchParams.get('university');
    if (uni !== null) {
      setUniversity(uni);
    }
  }, [searchParams]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (category && category !== 'all') params.append('category', category);
      if (listingType && listingType !== 'all') params.append('listingType', listingType);
      if (condition && condition !== 'all') params.append('condition', condition);
      if (university.trim()) params.append('university', university.trim());
      if (sort) params.append('sort', sort);

      const res = await fetch(`/api/items?${params.toString()}`);
      const data = await res.json();
      if (data.success) {
        setItems(data.items || []);
      }
    } catch (err) {
      console.error('Failed to load items:', err);
    } finally {
      setLoading(false);
    }
  }, [searchQuery, category, listingType, condition, university, sort]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      const updated = recordMlSignal({
        type: 'search',
        keywords: extractTokens(searchQuery),
        category: category !== 'all' ? category : undefined,
        listingType: listingType !== 'all' ? listingType : undefined,
      });
      setMlProfile(updated);
    }
    fetchItems();
  };

  const handleCategoryChange = (cat: string) => {
    setCategory(cat);
    if (cat !== 'all') {
      setMlProfile(recordMlSignal({ type: 'filter', category: cat }));
    }
  };

  const handleTypeChange = (type: string) => {
    setListingType(type);
    if (type !== 'all') {
      setMlProfile(recordMlSignal({ type: 'filter', listingType: type }));
    }
  };

  const handleItemClick = (item: Item) => {
    const updated = recordMlSignal({
      type: 'click',
      itemId: item.id,
      category: item.category,
      listingType: item.listingType,
      condition: item.condition,
      price: item.listingType === 'RENT' ? item.rentalRate : item.price,
      keywords: extractTokens(`${item.title} ${item.description}`),
      university: item.seller?.university,
    });
    setMlProfile(updated);
  };

  const handleResetMl = () => {
    setMlProfile(resetClientMlProfile());
  };

  const rankedItems = useMemo(() => {
    if (!mlProfile || items.length === 0) {
      return items.map((item) => ({ item, mlMeta: undefined as ItemMlMeta | undefined }));
    }
    const ranked = rankItemsAdaptively(items, mlProfile, searchQuery);
    if (sort === 'adaptive') {
      return ranked.map((r) => ({
        item: r.item,
        mlMeta: { score: r.score, reasons: r.reasons, dealLabel: r.dealLabel } as ItemMlMeta,
      }));
    }
    const metaById = new Map(
      ranked.map((r) => [
        r.item.id,
        { score: r.score, reasons: r.reasons, dealLabel: r.dealLabel } as ItemMlMeta,
      ])
    );
    return items.map((item) => ({ item, mlMeta: metaById.get(item.id) }));
  }, [items, mlProfile, searchQuery, sort]);

  const topAffinity = useMemo(() => {
    if (!mlProfile) return 'Appliances';
    return (
      Object.entries(mlProfile.categoryWeights).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Appliances'
    );
  }, [mlProfile]);

  const handleResetFilters = () => {
    setSearchQuery('');
    setCategory('all');
    setListingType('all');
    setCondition('all');
    setSort('adaptive');
    setUniversity('');
  };

  return (
    <div className="w-full">
      {/* Hero Banner with Pill Search Bar matching reference */}
      <HeroBanner
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        onSearchSubmit={handleSearchSubmit}
        listingType={listingType}
        setListingType={setListingType}
      />

      {/* Main Marketplace Grid */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Category & Filter Pills matching the screenshot */}
        <FilterBar
          selectedCategory={category}
          setSelectedCategory={handleCategoryChange}
          selectedType={listingType}
          setSelectedType={handleTypeChange}
          selectedCondition={condition}
          setSelectedCondition={setCondition}
          selectedSort={sort}
          setSelectedSort={setSort}
          itemCount={items.length}
        />

        {/* Adaptive ML Engine Status Strip */}
        {mlProfile && (
          <div className="mb-5 px-3.5 py-2.5 rounded-2xl bg-slate-900/70 border border-sky-500/25 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <div className="p-1.5 rounded-lg bg-sky-500/15 text-sky-400">
                <Brain className="w-3.5 h-3.5" />
              </div>
              <span className="font-semibold text-white flex items-center gap-1">
                Adaptive ML Engine
                <Sparkles className="w-3 h-3 text-sky-400" />
              </span>
              <span className="text-slate-500 hidden sm:inline">•</span>
              <span className="text-slate-400 text-[11px]">
                {mlProfile.totalSignals > 0
                  ? `Learned from ${mlProfile.totalSignals} signal${mlProfile.totalSignals === 1 ? '' : 's'} • Top affinity: ${topAffinity}`
                  : 'Personalizing live as you search, filter & browse'}
              </span>
            </div>
            {mlProfile.totalSignals > 0 && (
              <button
                type="button"
                onClick={handleResetMl}
                className="text-[11px] font-semibold text-slate-400 hover:text-sky-400 transition-colors"
              >
                Reset Preferences
              </button>
            )}
          </div>
        )}

        {/* Listings Grid: 2 columns on mobile (as in the phone mockup!), 3 on tablet, 4 on desktop */}
        {loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {[...Array(8)].map((_, i) => (
              <div
                key={i}
                className="rounded-2xl bg-slate-800/50 border border-slate-700/50 overflow-hidden animate-pulse flex flex-col aspect-[3/4]"
              >
                <div className="h-40 bg-slate-700/50" />
                <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <div className="h-3.5 bg-slate-700 rounded w-3/4" />
                    <div className="h-3 bg-slate-750 rounded w-1/2" />
                  </div>
                  <div className="h-5 bg-slate-700 rounded w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="text-center py-16 px-4 rounded-3xl bg-slate-800/40 border border-slate-700/60 max-w-md mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-slate-800 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <PackageOpen className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-white">No items found</h3>
            <p className="mt-1 text-xs text-slate-400 leading-relaxed">
              We couldn&apos;t find any items matching your active category or search query.
            </p>
            <button
              onClick={handleResetFilters}
              className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-sky-400 border border-slate-600 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All Filters</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-6">
            {rankedItems.map(({ item, mlMeta }) => (
              <ItemCard
                key={item.id}
                item={item}
                mlMeta={mlMeta}
                onItemClick={() => handleItemClick(item)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-slate-400">
          Loading Second Life...
        </div>
      }
    >
      <ExploreContent />
    </Suspense>
  );
}
