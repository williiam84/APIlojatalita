import express from 'express';
import mysql from 'mysql2';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

// ====================== CONFIGURAÇÕES INICIAIS ======================
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

app.use(cors());
app.use(express.json());
app.use('/api/image', express.static(uploadDir));
app.use(express.static(path.join(__dirname, 'public')));

// ====================== BANCO DE DADOS ======================
const db = mysql.createPool({
  host: '127.0.0.1',
  user: 'talita',
  password: 'Talita123!',
  database: 'talita_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

db.query('SELECT 1', (err) => {
  if (err) console.error('❌ Erro ao conectar ao MySQL:', err);
  else console.log('✅ Conectado ao MySQL!');
});

// ====================== CRIAR ADMIN AUTOMATICAMENTE ======================
const criarAdmin = async () => {
  const emailAdmin = 'admin@talita.com';
  const senhaAdmin = await bcrypt.hash('admin123', 10);

  db.query('SELECT * FROM usuarios WHERE email=?', [emailAdmin], (err, results) => {
    if (err) return console.error(err);
    if (results.length === 0) {
      db.query(
        'INSERT INTO usuarios (nome, email, senha, tipo) VALUES (?, ?, ?, ?)',
        ['Administrador', emailAdmin, senhaAdmin, 'admin'],
        (err) => {
          if (err) console.error('❌ Erro ao criar admin:', err);
          else console.log('✅ Admin criado: admin@talita.com / admin123');
        }
      );
    } else {
      console.log('✅ Admin já existe');
    }
  });
};
criarAdmin();

// ====================== MULTER ======================
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, unique + path.extname(file.originalname));
  }
});
const upload = multer({ storage });

// ====================== ROTAS ======================

// Registrar usuário
app.post('/api/register', async (req, res) => {
  const { nome, email, senha, tipo, endereco, numero_casa, bairro } = req.body;

  if (!nome || !email || !senha || !tipo)
    return res.json({ sucesso: false, mensagem: 'Preencha todos os campos obrigatórios!' });

  db.query('SELECT * FROM usuarios WHERE email=?', [email], async (err, results) => {
    if (err) return res.json({ sucesso: false, mensagem: 'Erro no servidor.' });
    if (results.length > 0) return res.json({ sucesso: false, mensagem: 'E-mail já cadastrado!' });

    try {
      const hashed = await bcrypt.hash(senha, 10);
      db.query(
        'INSERT INTO usuarios (nome, email, senha, tipo, endereco, numero_casa, bairro) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [nome, email, hashed, tipo, endereco || null, numero_casa || null, bairro || null],
        (err) => {
          if (err) return res.json({ sucesso: false, mensagem: 'Erro ao cadastrar usuário.' });
          res.json({ sucesso: true, mensagem: 'Usuário cadastrado com sucesso!' });
        }
      );
    } catch (err) {
      res.json({ sucesso: false, mensagem: 'Erro ao cadastrar usuário.' });
    }
  });
});

// Login
app.post('/api/login', async (req, res) => {
  const { email, senha } = req.body;

  db.query('SELECT * FROM usuarios WHERE email=?', [email], async (err, results) => {
    if (err) return res.json({ sucesso: false, mensagem: 'Erro no servidor.' });
    if (results.length === 0) return res.json({ sucesso: false, mensagem: 'Usuário não encontrado.' });

    const user = results[0];
    const match = await bcrypt.compare(senha, user.senha);
    if (!match) return res.json({ sucesso: false, mensagem: 'Senha incorreta.' });

    res.json({
      sucesso: true,
      mensagem: 'Login realizado!',
      usuario: {
        id: user.id,
        nome: user.nome,
        tipo: user.tipo,
        email: user.email,
        endereco: user.endereco,
        numero_casa: user.numero_casa,
        bairro: user.bairro
      }
    });
  });
});

// Atualizar perfil do usuário
// Atualizar perfil
app.put('/api/atualizar-perfil/:id', (req, res) => {
  const { id } = req.params;
  const { endereco, numero_casa, bairro } = req.body;

  if (!endereco || !numero_casa || !bairro)
    return res.json({ sucesso: false, mensagem: 'Preencha todos os campos!' });

  const query = 'UPDATE usuarios SET endereco=?, numero_casa=?, bairro=? WHERE id=?';
  db.query(query, [endereco, numero_casa, bairro, id], (err, results) => {
    if (err) {
      console.error(err);
      return res.json({ sucesso: false, mensagem: 'Erro ao atualizar perfil.' });
    }
    if (results.affectedRows === 0) {
      return res.json({ sucesso: false, mensagem: 'Usuário não encontrado.' });
    }
    res.json({ sucesso: true, mensagem: 'Perfil atualizado com sucesso!' });
  });
});

// ====================== PRODUTOS ======================
app.post('/api/add-produto', upload.single('imagem'), (req, res) => {
  const { nome, preco, status } = req.body;
  const imagem = req.file ? req.file.filename : null;

  if (!nome || !preco) return res.status(400).json({ mensagem: 'Preencha todos os campos!' });

  db.query('INSERT INTO produtos (nome, preco, status, imagem) VALUES (?, ?, ?, ?)', [nome, preco, status || 'Ativo', imagem], (err) => {
    if (err) return res.status(500).json({ mensagem: 'Erro ao adicionar produto.' });
    res.json({ sucesso: true, mensagem: 'Produto adicionado com sucesso!' });
  });
});

app.put('/api/edit-produto/:id', upload.single('imagem'), (req, res) => {
  const { id } = req.params;
  const { nome, preco, status } = req.body;
  const imagem = req.file ? req.file.filename : null;

  let query = 'UPDATE produtos SET nome=?, preco=?, status=?';
  const params = [nome, preco, status];
  if (imagem) {
    query += ', imagem=?';
    params.push(imagem);
  }
  query += ' WHERE id=?';
  params.push(id);

  db.query(query, params, (err) => {
    if (err) return res.status(500).json({ mensagem: 'Erro ao editar produto.' });
    res.json({ sucesso: true, mensagem: 'Produto atualizado com sucesso!' });
  });
});

app.delete('/api/delete-produto/:id', (req, res) => {
  const { id } = req.params;

  db.query('DELETE FROM produtos WHERE id=?', [id], (err) => {
    if (err) return res.status(500).json({ mensagem: 'Erro ao excluir produto.' });
    res.json({ sucesso: true, mensagem: 'Produto excluído com sucesso!' });
  });
});
app.get('/api/list-produtos', (req, res) => {
  const sql = "SELECT * FROM produtos WHERE status = 'Ativo'";
  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ erro: err });
    res.json(results);
  });
});

// ====================== FRONTEND ======================
app.get(/.*/, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ====================== INICIAR SERVIDOR ======================
app.listen(PORT, '0.0.0.0', () => console.log(`🚀 Servidor rodando na porta ${PORT}`));
