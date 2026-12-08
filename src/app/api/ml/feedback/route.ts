import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { applyServerFeedback, getServerProfile } from '@/lib/mlStore';
import { InteractionEvent } from '@/lib/adaptiveMlEngine';

export async function GET(request: Request) {
  const user = await getCurrentUser();
  const { searchParams } = new URL(request.url);
  const sessionKey = user?.id || searchParams.get('sessionId') || 'anonymous';
  const profile = getServerProfile(sessionKey);

  return NextResponse.json({
    success: true,
    profile,
  });
}

export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();
    const body = await request.json();
    const sessionKey = user?.id || body.sessionId || 'anonymous';

    const event: InteractionEvent = {
      type: body.type || 'view',
      itemId: body.itemId,
      category: body.category,
      listingType: body.listingType,
      condition: body.condition,
      price: typeof body.price === 'number' ? body.price : null,
      keywords: Array.isArray(body.keywords) ? body.keywords : undefined,
      university: body.university,
      timestamp: Date.now(),
    };

    const updatedProfile = applyServerFeedback(sessionKey, event);

    return NextResponse.json({
      success: true,
      profile: updatedProfile,
    });
  } catch (error) {
    console.error('ML feedback error:', error);
    return NextResponse.json({ error: 'Failed to record ML feedback' }, { status: 500 });
  }
}
