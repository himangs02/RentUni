import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getServerProfile, loadCatalogForMl, setServerProfile } from '@/lib/mlStore';
import { AdaptiveUserProfile, rankItemsAdaptively } from '@/lib/adaptiveMlEngine';

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const body = await request.json().catch(() => ({}));
    const sessionKey = user?.id || body.sessionId || 'anonymous';

    let profile: AdaptiveUserProfile = getServerProfile(sessionKey);
    if (body.profile && typeof body.profile === 'object' && typeof body.profile.totalSignals === 'number') {
      // Sync richer client profile if it has more signals
      if (body.profile.totalSignals >= profile.totalSignals) {
        profile = body.profile as AdaptiveUserProfile;
        setServerProfile(sessionKey, profile);
      }
    }

    const catalog = await loadCatalogForMl();
    const search = typeof body.search === 'string' ? body.search : '';
    const ranked = rankItemsAdaptively(catalog, profile, search);

    const topCategory = Object.entries(profile.categoryWeights).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Appliances';
    const topType =
      (profile.listingTypeWeights.RENT || 0) >= (profile.listingTypeWeights.SELL || 0) ? 'RENT' : 'SELL';

    return NextResponse.json({
      success: true,
      ranked,
      telemetry: {
        totalSignals: profile.totalSignals,
        learningRate: profile.learningRate,
        explorationRate: profile.explorationRate,
        topCategory,
        topType,
        targetPriceMean: profile.targetPriceMean,
      },
    });
  } catch (error) {
    console.error('ML recommend error:', error);
    return NextResponse.json({ error: 'Failed to generate adaptive recommendations' }, { status: 500 });
  }
}
