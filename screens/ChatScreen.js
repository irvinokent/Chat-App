import React, { useState, useEffect, useLayoutEffect } from 'react';
import { View, Text, TextInput, Button, FlatList, StyleSheet, TouchableOpacity, Image, Alert } from 'react-native';
import { collection, addDoc, query, orderBy, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { signOut } from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ImagePicker from 'expo-image-picker'; // Untuk ambil gambar
import { db, auth } from '../firebaseConfig';

export default function ChatScreen({ navigation }) {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');

  // Logout Button di Header
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <Button onPress={() => signOut(auth)} title="Logout" color="red" />
      ),
    });
  }, [navigation]);

  useEffect(() => {
    // 1. Load data Offline dulu jika ada (Fitur Offline Mode) 
    loadCachedMessages();

    // 2. Subscribe ke Firestore Realtime
    const q = query(collection(db, "chats"), orderBy("createdAt", "desc"));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const fetchedMessages = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      setMessages(fetchedMessages);
      // Simpan ke Local Storage setiap ada update (Cache)
      saveMessagesToCache(fetchedMessages);
    });

    return unsubscribe;
  }, []);

  // Fungsi Cache: Simpan ke AsyncStorage
  const saveMessagesToCache = async (msgs) => {
    try {
      await AsyncStorage.setItem('cached_chats', JSON.stringify(msgs));
    } catch (e) { console.error(e); }
  };

  // Fungsi Cache: Load dari AsyncStorage
  const loadCachedMessages = async () => {
    try {
      const cached = await AsyncStorage.getItem('cached_chats');
      if (cached) setMessages(JSON.parse(cached));
    } catch (e) { console.error(e); }
  };

  // Kirim Pesan Teks
  const sendMessage = async () => {
    if (inputText.trim() === "") return;
    
    await addDoc(collection(db, "chats"), {
      text: inputText,
      user: auth.currentUser.email,
      createdAt: serverTimestamp(),
      type: 'text' // Penanda tipe pesan
    });
    setInputText("");
  };

  // Fitur Upload Gambar (Base64) 
  const pickImage = async () => {
    // Minta izin galeri
    let permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (permissionResult.granted === false) {
      alert("Permission to access camera roll is required!");
      return;
    }

    let result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      // Kompres gambar agar Base64 tidak terlalu panjang (Maks 1MB Firestore)
      quality: 0.5, 
      base64: true, // Minta output dalam bentuk Base64
    });

    if (!result.canceled && result.assets) {
      const base64Img = `data:image/jpeg;base64,${result.assets[0].base64}`;
      
      // Kirim Base64 ke Firestore
      try {
        await addDoc(collection(db, "chats"), {
          image: base64Img, // String Base64 disimpan langsung di DB
          user: auth.currentUser.email,
          createdAt: serverTimestamp(),
          type: 'image'
        });
      } catch (error) {
        Alert.alert("Gagal Upload", "Gambar terlalu besar untuk Firestore (Max 1MB).");
      }
    }
  };

  const renderItem = ({ item }) => {
    const isMyMessage = item.user === auth.currentUser.email;
    return (
      <View style={[styles.msgContainer, isMyMessage ? styles.myMsg : styles.otherMsg]}>
        <Text style={styles.sender}>{item.user}</Text>
        
        {item.type === 'image' ? (
          <Image source={{ uri: item.image }} style={styles.chatImage} />
        ) : (
          <Text style={styles.msgText}>{item.text}</Text>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={messages}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        inverted // Chat dari bawah ke atas
      />
      <View style={styles.inputContainer}>
        {/* Tombol Upload Gambar */}
        <TouchableOpacity onPress={pickImage} style={styles.imgBtn}>
           <Text style={{fontSize: 20}}>📷</Text>
        </TouchableOpacity>
        
        <TextInput
          style={styles.input}
          value={inputText}
          onChangeText={setInputText}
          placeholder="Ketik pesan..."
        />
        <Button title="Kirim" onPress={sendMessage} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f5f5f5' },
  inputContainer: { flexDirection: 'row', padding: 10, backgroundColor: 'white', alignItems: 'center' },
  input: { flex: 1, borderWidth: 1, borderColor: '#ddd', borderRadius: 20, paddingHorizontal: 15, height: 40, marginHorizontal: 10 },
  imgBtn: { padding: 5 },
  msgContainer: { margin: 10, padding: 10, borderRadius: 10, maxWidth: '80%' },
  myMsg: { alignSelf: 'flex-end', backgroundColor: '#DCF8C6' },
  otherMsg: { alignSelf: 'flex-start', backgroundColor: 'white' },
  sender: { fontSize: 10, color: 'gray', marginBottom: 5 },
  msgText: { fontSize: 16 },
  chatImage: { width: 200, height: 200, borderRadius: 10, resizeMode: 'cover' }
});
