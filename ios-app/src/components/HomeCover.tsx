import React, {useEffect, useState} from 'react';
import {Image, ImageBackground, Modal, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {COLORS} from '../theme';

const covers = [
  require('../../assets/ridge0.png'),
  require('../../assets/ridge1.png'),
  require('../../assets/ridge2.png'),
];
const tones = ['#E9AB90','#98C6AE','#B9B1DA','#A0BFDE'];
const key = 'legionlink.appearance.v1';

export function useAppearance() {
  const [choice,set] = useState([0,0]);
  const [ready,markReady] = useState(false);
  useEffect(()=>{
    let active=true;
    AsyncStorage.getItem(key).then(raw=>{
      if(!raw || !active) return;
      const data = JSON.parse(raw);
      if(Array.isArray(data) && data.length===2 && data.every(Number.isInteger) &&
        covers[data[0]] && tones[data[1]]) set(data);
    }).catch(()=>{}).finally(()=>{ if(active) markReady(true); });
    return ()=>{active=false;};
  },[]);
  function choose(cover:number, accent:number) {
    set([cover,accent]);
    AsyncStorage.setItem(key,JSON.stringify([cover,accent])).catch(()=>{});
  }
  return {cover:choice[0], color:tones[choice[1]], accent:choice[1], choose, ready};
}

type Props = {look:ReturnType<typeof useAppearance>;host:string; status:string; latency:number|null;
  battery?:number|null; hz?:number|null; onConnect:()=>void};

export function HomeCover({look,host,status,latency,battery,hz,onConnect}:Props) {
  const [open,show] = useState(false);
  const live=status==='connected';
  const pending=status==='connecting'||status==='reconnecting';
  return <>
    <View style={s.header}>
      <Text style={s.title}><Text style={{color:look.color}}>⁄⁄  </Text>LegionLink</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="Оформление" disabled={!look.ready}
        onPress={()=>show(true)} style={s.icon}>
        <Ionicons name="options-outline" size={22} color={COLORS.textPrimary}/>
      </Pressable>
    </View>
    <ImageBackground source={covers[look.cover]} style={s.cover} resizeMode="stretch">
      <View style={s.shade}/>
      <Text style={s.state}>{live ? '●  В сети'+(latency!=null?'   ·   '+latency+' мс':'') : pending?'Подключение…':'Нет подключения'}</Text>
      <Text style={s.host} numberOfLines={1} adjustsFontSizeToFit>{live?host:'Ваш компьютер'}</Text>
      {live && <Text style={s.state}>{[battery!=null?battery+'% заряда':'',hz?hz+' Гц':''].filter(Boolean).join('   ·   ')}</Text>}
      <Pressable style={s.button} onPress={onConnect} accessibilityRole="button">
        <Ionicons name={live?'laptop-outline':'qr-code-outline'} color="#17212A" size={17}/>
        <Text style={s.label}>{live?'Мои ПК':'Подключить ПК'}</Text>
      </Pressable>
    </ImageBackground>
    <Modal visible={open} presentationStyle="pageSheet" animationType="slide" onRequestClose={()=>show(false)}>
      <ScrollView style={{backgroundColor:COLORS.bg}} contentContainerStyle={{padding:20,gap:18}}>
        <View style={s.header}>
          <Text style={s.title}>Оформление</Text>
          <Pressable hitSlop={10} onPress={()=>show(false)}><Text style={{color:look.color,fontSize:17}}>Готово</Text></Pressable>
        </View>
        <Text style={s.sub}>Цвет акцента</Text>
        <View style={{flexDirection:'row',gap:18}}>
          {tones.map((color,i)=><Pressable key={color} accessibilityRole="radio"
            accessibilityState={{checked:i===look.accent}} accessibilityLabel={['Персик','Шалфей','Лаванда','Голубой'][i]}
            onPress={()=>look.choose(look.cover,i)} style={[s.icon,{backgroundColor:color,borderRadius:22}]}>
            {i===look.accent&&<Ionicons name="checkmark" color="#17212A" size={23}/>}
          </Pressable>)}
        </View>
        <Text style={s.sub}>Обложка</Text>
        {covers.map((src,i)=><Pressable key={i} onPress={()=>look.choose(i,look.accent)} accessibilityRole="radio"
          accessibilityState={{checked:i===look.cover}} style={{borderRadius:18,borderWidth:2,overflow:'hidden',borderColor:i===look.cover?look.color:COLORS.border}}>
          <Image source={src} resizeMode="stretch" style={{width:'100%',height:115}}/>
          <Text style={{position:'absolute',left:16,bottom:15,color:'white',fontWeight:'600',fontSize:17}}>{['Закат','Туман','Сумерки'][i]}</Text>
        </Pressable>)}
      </ScrollView>
    </Modal>
  </>;
}
const s=StyleSheet.create({
  header:{flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  icon:{height:44,width:44,alignItems:'center',justifyContent:'center',backgroundColor:COLORS.surface,borderRadius:16},
  title:{fontWeight:'700',fontSize:24,letterSpacing:-0.6,color:COLORS.textPrimary},
  sub:{fontWeight:'600',fontSize:18,color:COLORS.textPrimary},
  cover:{backgroundColor:COLORS.surface,borderRadius:23,overflow:'hidden',padding:20,gap:7,minHeight:184,justifyContent:'center'},
  shade:{...StyleSheet.absoluteFillObject,backgroundColor:'rgba(10,16,22,0.20)'},
  state:{fontSize:13,color:'#F1F3F5',fontWeight:'500'},
  host:{color:'white',fontSize:24,fontWeight:'700',letterSpacing:-0.6,maxWidth:'78%'},
  button:{backgroundColor:'#F7F7F6',borderRadius:14,alignSelf:'flex-start',flexDirection:'row',alignItems:'center',gap:8,paddingHorizontal:15,minHeight:44,marginTop:10},
  label:{color:'#17212A',fontSize:14,fontWeight:'600'},
});

