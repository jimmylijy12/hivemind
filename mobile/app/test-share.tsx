import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Image } from 'expo-image';
import { Redirect } from 'expo-router';
import { useAuth } from '@clerk/clerk-expo';
import { captureRef } from 'react-native-view-shot';
import ShareNewsCard from '../components/ShareNewsCard';
import ShareResultCard from '../components/ShareResultCard';
import { db } from '../services/supabase';
import { NewsCard } from '../types';

/** Dev-only: captures both share cards off-screen (as the app does) and shows the PNGs.
 * hivemind://test-share */
export default function TestShare() {
  const { getToken } = useAuth();
  const [news, setNews] = useState<NewsCard | null>(null);
  const [uris, setUris] = useState<{ news?: string; result?: string; err?: string }>({});
  const newsRef = useRef<View>(null);
  const resultRef = useRef<View>(null);

  useEffect(() => {
    if (!__DEV__) return;
    (async () => {
      const client = db(await getToken({ template: 'supabase' }));
      const { data } = await client.from('news_cards').select('*').not('image_url', 'is', null)
        .order('published_at', { ascending: false }).limit(1);
      if (data?.[0]) setNews(data[0]);
    })();
  }, []);

  const capture = async () => {
    try {
      const n = await captureRef(newsRef, { format: 'png', result: 'tmpfile' });
      const r = await captureRef(resultRef, { format: 'png', result: 'tmpfile' });
      setUris({ news: n, result: r });
    } catch (e: any) { setUris({ err: String(e?.message ?? e) }); }
  };

  if (!__DEV__) return <Redirect href="/" />;
  return (
    <View style={{ flex: 1, backgroundColor: '#888', paddingTop: 60, alignItems: 'center', gap: 8 }}>
      {uris.err && <Text>{uris.err}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {uris.news && <Image source={{ uri: uris.news }} style={{ width: 180, height: 225 }} />}
        {uris.result && <Image source={{ uri: uris.result }} style={{ width: 180, height: 225 }} />}
      </View>
      {/* Same situation as in the app: off-screen inside an overflow-hidden parent. */}
      <View style={{ width: 10, height: 10, overflow: 'hidden' }}>
        <View style={styles.off}>
          {news && <ShareNewsCard ref={newsRef} news={news} onImageReady={() => setTimeout(capture, 300)} />}
          <ShareResultCard ref={resultRef} result={{
            question: 'Will Craig Bellamy still be Wales head coach when Euro 2028 opens?',
            labelA: 'Yes', labelB: 'No', pctA: 72, pctB: 28, mine: 'a', total: 140,
            colorA: '#22C55E', colorB: '#F43F5E',
          }} />
        </View>
      </View>
    </View>
  );
}
const styles = StyleSheet.create({ off: { position: 'absolute', left: -10000, top: 0 } });
