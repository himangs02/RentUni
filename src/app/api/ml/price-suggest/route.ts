import { NextResponse } from 'next/server';
import { estimateMarketPrice } from '@/lib/adaptiveMlEngine';
import { loadCatalogForMl } from '@/lib/mlStore';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const catalog = await loadCatalogForMl();

    const suggestion = estimateMarketPrice(
      {
        id: body.id,
        title: body.title || '',
        description: body.description || '',
        category: body.category || 'Appliances',
        condition: body.condition || 'Good',
        listingType: body.listingType || 'RENT',
        rentalPeriod: body.rentalPeriod || 'daily',
      },
      catalog
    );

    return NextResponse.json({
      success: true,
      suggestion,
    });
  } catch (error) {
    console.error('ML price-suggest error:', error);
    return NextResponse.json({ error: 'Failed to estimate market price' }, { status: 500 });
  }
}
