import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { HopeAmbientBackground } from '../../components/HopeAmbientBackground';
import { LiquidGlassTabBar } from '../../components/LiquidGlassTabBar';
import { useApp } from '../../context/AppContext';

export default function TabsLayout() {
  const { theme } = useApp();

  return (
    <View style={[styles.root, { backgroundColor: theme.surface }]}>
      <HopeAmbientBackground routeScope="tabs" />
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
        }}
        tabBar={(props) => <LiquidGlassTabBar {...props} />}
      >
        <Tabs.Screen name="index" options={{ title: 'Tổng quan' }} />
        <Tabs.Screen name="calendar" options={{ title: 'Lịch' }} />
        <Tabs.Screen name="stats" options={{ title: 'Thu nhập' }} />
      </Tabs>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
