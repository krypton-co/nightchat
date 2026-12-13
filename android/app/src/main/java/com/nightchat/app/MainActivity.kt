package com.nightchat.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Night = Color(0xFF090B12)
private val Panel = Color(0xFF151A27)
private val Accent = Color(0xFF8B5CF6)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { NightChatApp() }
    }
}

@Composable
fun NightChatApp() {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var status by remember { mutableStateOf("Подключите сервер NIGHTCHAT для входа") }

    MaterialTheme(colorScheme = darkColorScheme(
        primary = Accent,
        background = Night,
        surface = Panel
    )) {
        Surface(modifier = Modifier.fillMaxSize(), color = Night) {
            Column(
                modifier = Modifier.fillMaxSize().padding(24.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center
            ) {
                Text("NIGHTCHAT", fontSize = 34.sp, fontWeight = FontWeight.Black, color = Color.White)
                Text("YOUR PRIVATE SPACE", color = Accent, letterSpacing = 3.sp, fontSize = 11.sp)
                Spacer(Modifier.height(32.dp))
                Card(colors = CardDefaults.cardColors(containerColor = Panel), shape = RoundedCornerShape(22.dp)) {
                    Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                        Text("Вход в аккаунт", color = Color.White, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        OutlinedTextField(value = email, onValueChange = { email = it }, label = { Text("Email") }, singleLine = true)
                        OutlinedTextField(value = password, onValueChange = { password = it }, label = { Text("Пароль") }, singleLine = true)
                        Button(onClick = { status = "API ещё не подключён. Укажите адрес сервера в build.gradle.kts." }, modifier = Modifier.fillMaxWidth()) {
                            Text("ВОЙТИ")
                        }
                        Text(status, color = Color.LightGray, fontSize = 12.sp)
                    }
                }
                Spacer(Modifier.height(24.dp))
                Text("Единый аккаунт • Все устройства", color = Color.Gray, fontSize = 12.sp)
            }
        }
    }
}
