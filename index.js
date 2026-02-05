// server.js
const express = require("express");
const cors = require("cors");
const admin = require("./db/FirebaseConfig").firebaseAdmin; // your Firebase admin setup
const multer = require("multer");


const app = express();
const port = 2026;

// Middlewares
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/* 🔹 Multer (store image in memory) */
const upload = multer({
  storage: multer.memoryStorage(),
});


// Firebase setup
const firestore=admin.firestore();
const realtimeDatabase = admin.database();

// GET admin login data (no validation)
app.get("/get-admin-login", async (req, res) => {
  try {
    const snapshot = await realtimeDatabase.ref("adminlogin").once("value");
    const adminLoginData = snapshot.val();

    if (!adminLoginData) {
      return res.status(404).json({
        success: false,
        message: "Admin login data not found"
      });
    }

    return res.status(200).json({
      success: true,
      data: adminLoginData
    });
  } catch (error) {
    console.error("Fetch Admin Login Error:", error);
    res.status(500).json({
      success: false,
      message: "Server error"
    });
  }
});



// 🔹 GET Categories
app.get("/get-categories", async (req, res) => {
  try {
    const snapshot = await realtimeDatabase.ref("categories").once("value");
    const data = snapshot.val();

    const categories = data
      ? Object.keys(data).map((key) => ({ id: key, name: data[key].name }))
      : [];

    res.json({ success: true, categories });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// 🔹 POST Add Category
app.post("/add-category", async (req, res) => {
  const { name } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: "Category name required" });
  }

  try {
    const newCategoryRef = realtimeDatabase.ref("categories").push();
    await newCategoryRef.set({ name: name.trim() });

    res.json({ success: true, message: "Category added successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// 🔹 PUT edit category
app.put("/edit-category/:id", async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ success: false, message: "Category name required" });
  }

  try {
    await realtimeDatabase.ref(`categories/${id}`).update({ name: name.trim() });
    res.json({ success: true, message: "Category updated successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});

// 🔹 DELETE category
app.delete("/delete-category/:id", async (req, res) => {
  const { id } = req.params;

  try {
    await realtimeDatabase.ref(`categories/${id}`).remove();
    res.json({ success: true, message: "Category deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Server error" });
  }
});




//GET products
app.post("/add-product", upload.single("image"), async (req, res) => {
  try {
    const { name, category, color, price, offer } = req.body;

    if (!req.file) {
      return res.json({
        success: false,
        message: "Image is required",
      });
    }

    /* 🔹 Convert image to Base64 */
    const imageBase64 = req.file.buffer.toString("base64");

    /* 🔹 Product object */
    const productData = {
      name,
      category,
      color,
      price: Number(price),
      offer: Number(offer),
      image: imageBase64, // ✅ Base64 image
      imageType: req.file.mimetype,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      status: "active",
    };

    /* 🔹 Store in Firestore */
    await firestore.collection("products").add(productData);

    res.json({
      success: true,
      message: "Product added successfully",
    });
  } catch (error) {
    console.error("Add Product Error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to add product",
    });
  }
});

// 🔹 GET all products from Firestore (with Base64 image)
app.get("/get-products", async (req, res) => {
  try {
    const snapshot = await firestore.collection("products").get();

    const products = snapshot.docs.map((doc) => {
      const data = doc.data();

      return {
        id: doc.id,
        ...data,
        // 🔹 Convert Base64 + mimetype into browser-readable image
        imageUrl: data.image
          ? `data:${data.imageType};base64,${data.image}`
          : null,
      };
    });

    res.json({
      success: true,
      products,
    });
  } catch (err) {
    console.error("Firestore fetch error:", err);
    res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    });
  }
});


// Edit Product (PUT)
app.put("/edit-product/:id", async (req, res) => {
  try {
    const { name, category, color, price, offer } = req.body;
    const productRef = firestore.collection("products").doc(req.params.id);

    await productRef.update({ name, category, color, price, offer });
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Failed to update product" });
  }
});

// Delete Product
app.delete("/delete-product/:id", async (req, res) => {
  try {
    await firestore.collection("products").doc(req.params.id).delete();
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: "Failed to delete product" });
  }
});



/* =========================
   POST HELP REQUEST
========================= */
app.post("/help", upload.single("screenshot"), async (req, res) => {
  try {
    const { name, phone, email, concern } = req.body;

    if (!name || !phone || !concern) {
      return res.status(400).json({ message: "Required fields missing" });
    }

    await firestore.collection("help").add({
      name,
      phone,
      email: email || "",
      concern,
      screenshot: "", // can add storage later
      resolved: false,
      rejected: false,
      createdAt: new Date(),
    });

    res.status(200).json({ message: "Help request submitted" });
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
});

/* =========================
   GET ALL HELP REQUESTS
========================= */
app.get("/help", async (req, res) => {
  const snapshot = await firestore
    .collection("help")
    .orderBy("createdAt", "desc")
    .get();

  const data = snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data(),
  }));

  res.json(data);
});

/* =========================
   UPDATE HELP STATUS
========================= */
app.put("/help/:id", async (req, res) => {
  const { resolved, rejected } = req.body;

  await firestore.collection("help").doc(req.params.id).update({
    resolved,
    rejected,
  });

  res.json({ message: "Status updated" });
});




// POST – CREATE CONSULTANCY
app.post("/consultancy", upload.single("image"), async (req, res) => {
  try {
    const firestore = admin.firestore();

    const data = {
      name: req.body.name || "",
      email: req.body.email || "",
      phone: req.body.phone,
      problem: req.body.problem,
      date: req.body.date,
      createdAt: new Date(),
    };

    await firestore.collection("consultancy").add(data);
    res.status(200).json({ message: "Consultancy booked" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET – FETCH ALL CONSULTANCIES
app.get("/consultancy", async (req, res) => {
  const firestore = admin.firestore();
  const snap = await firestore.collection("consultancy")
    .orderBy("createdAt", "desc").get();

  const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  res.json(data);
});

// DELETE – REMOVE CONSULTANCY
app.delete("/consultancy/:id", async (req, res) => {
  const firestore = admin.firestore();
  await firestore.collection("consultancy").doc(req.params.id).delete();
  res.json({ success: true });
});

// COUNT – FOR ADMIN NOTIFICATION
app.get("/api/consultancy/count", async (req, res) => {
  const firestore = admin.firestore();
  const snap = await firestore.collection("consultancy").get();
  res.json({ count: snap.size });
});




/* ================== SIGNUP API ================== */
app.post("/signup", async (req, res) => {
  try {
    const { name, email, phone, password } = req.body;

    if (!name || !email || !phone || !password) {
      return res.status(400).json({
        message: "All fields are required",
      });
    }

    const snapshot = await realtimeDatabase.ref("signup").once("value");
    const users = snapshot.val();

    if (users) {
      const alreadyExists = Object.values(users).find(
        (u) => u.phone === phone || u.email === email
      );

      if (alreadyExists) {
        return res.status(409).json({
          message: "User already registered",
        });
      }
    }

    await realtimeDatabase.ref("signup").push({
      name,
      email,
      phone,
      password, // ⚠️ Hash in production
      createdAt: new Date().toISOString(),
    });

    res.status(201).json({
      message: "Signup successful",
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({
      message: "Server error",
    });
  }
});
/* ===========================
   LOGIN API
=========================== */
app.post("/login", async (req, res) => {
  try {
    const { phone, password } = req.body;

    if (!phone || !password) {
      return res.status(400).json({
        success: false,
        message: "Phone number and password required",
      });
    }

    const snapshot = await realtimeDatabase.ref("signup").once("value");
    const users = snapshot.val();

    if (!users) {
      return res.status(404).json({
        success: false,
        message: "No users found",
      });
    }

    // 🔍 Find matching user
    const userFound = Object.values(users).find(
      (u) => u.phone === phone && u.password === password
    );

    if (!userFound) {
      return res.status(401).json({
        success: false,
        message: "Invalid phone number or password",
      });
    }

    return res.json({
      success: true,
      message: "Login successful",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});




/* ===========================
   GET USER ACCOUNT DETAILS
=========================== */
app.post("/account", async (req, res) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: "Phone number required",
      });
    }

    const snapshot = await realtimeDatabase.ref("signup").once("value");
    const users = snapshot.val();

    if (!users) {
      return res.status(404).json({
        success: false,
        message: "No users found",
      });
    }

    const user = Object.values(users).find(
      (u) => u.phone === phone
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    res.json({
      success: true,
      user,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});
/* ===========================
   UPDATE USER PROFILE
=========================== */
app.post("/update-profile", async (req, res) => {
  try {
    const { phone, name, email } = req.body;

    if (!phone || !name || !email) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const ref = realtimeDatabase.ref("signup");
    const snapshot = await ref.once("value");
    const users = snapshot.val();

    if (!users) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const userKey = Object.keys(users).find(
      (key) => users[key].phone === phone
    );

    if (!userKey) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    await ref.child(userKey).update({
      name,
      email,
    });

    res.json({
      success: true,
      message: "Profile updated successfully",
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: "Server error",
    });
  }
});

//change password in account page
app.post("/change-password", async (req, res) => {
  const { phone, oldPassword, newPassword } = req.body;

  try {
    const snapshot = await realtimeDatabase.ref("signup").once("value");
    const users = snapshot.val();

    const userKey = Object.keys(users).find(
      (key) => users[key].phone === phone
    );

    if (!userKey) {
      return res.json({ success: false, message: "User not found" });
    }

    if (users[userKey].password !== oldPassword) {
      return res.json({ success: false, message: "Incorrect current password" });
    }

    await realtimeDatabase.ref(`signup/${userKey}`).update({
      password: newPassword,
    });

    res.json({ success: true });
  } catch (err) {
    res.json({ success: false, message: "Server error" });
  }
});

// ================= UPDATE SETTINGS =================
app.post("/update-settings", async (req, res) => {
  const { phone, emailNotifications, smsNotifications, profileVisibility, darkMode } = req.body;

  if (!phone) {
    return res.json({ success: false, message: "Phone number is required" });
  }

  try {
    // Find user by phone number
    const snapshot = await realtimeDatabase.ref("signup").orderByChild("phone").equalTo(phone).once("value");
    const data = snapshot.val();

    if (!data) {
      return res.json({ success: false, message: "User not found" });
    }

    const userKey = Object.keys(data)[0];

    // Update settings fields
    await realtimeDatabase.ref(`signup/${userKey}`).update({
      emailNotifications,
      smsNotifications,
      profileVisibility,
      darkMode,
    });

    return res.json({ success: true, message: "Settings updated successfully" });
  } catch (err) {
    console.error(err);
    return res.json({ success: false, message: "Error updating settings" });
  }
});


// =====================================================
// GET CATEGORIES (Realtime DB)
// collection: categories
// =====================================================
app.get("/categories", async (req, res) => {
  try {
    const snap = await realtimeDatabase.ref("categories").once("value");
    const data = snap.val();

    if (!data) return res.json([]);

    // Convert object → array
    const categories = Object.values(data);
    res.json(categories);
  } catch (err) {
    console.error('Error fetching categories:', err);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// =====================================================
// GET API - Fetch product images by category
// =====================================================
app.get('/product-images/:category', async (req, res) => {
  try {
    const { category } = req.params;
    console.log('Fetching products for category:', category);
    
    const productsRef = firestore.collection('products');
    const snapshot = await productsRef
      .where('category', '==', category)
      .get();

    if (snapshot.empty) {
      console.log('No products found for category:', category);
      return res.json([]);
    }

    const products = [];
    snapshot.forEach(doc => {
      const data = doc.data();
      products.push({
        id: doc.id,
        name: data.name || 'Product',
        category: data.category,
        price: data.price || 0,
        description: data.description || '',
        image64: data.image64 || data.image || '',
        color: data.color || 'Not specified',
        material: data.material || 'PLA'
      });
    });

    console.log(`Found ${products.length} products`);
    res.json(products);
  } catch (error) {
    console.error('Error fetching products:', error);
    res.status(500).json({ error: 'Failed to fetch products' });
  }
});

// =====================================================
// GET API - Fetch single product details by ID
// =====================================================
app.get('/product/:productId', async (req, res) => {
  try {
    const { productId } = req.params;
    console.log('Fetching product with ID:', productId);
    
    const productRef = firestore.collection('products').doc(productId);
    const doc = await productRef.get();

    if (!doc.exists) {
      console.log('Product not found');
      return res.status(404).json({ error: 'Product not found' });
    }

    const productData = doc.data();
    console.log('Product found:', productData);
    
    const response = {
      id: doc.id,
      name: productData.name || 'Product',
      category: productData.category || '',
      price: productData.price || 0,
      color: productData.color || 'Not specified',
      material: productData.material || 'PLA',
      description: productData.description || 'No description available',
      image64: productData.image64 || productData.image || '',
      highlights: productData.highlights || [
        'High Quality 3D Print',
        'Durable Material',
        'Fast Delivery',
        'Custom Colors Available'
      ],
      specifications: productData.specifications || {
        dimensions: 'Standard',
        weight: 'Light',
        printTime: '2-3 days',
        warranty: '6 months'
      }
    };

    res.json(response);
  } catch (error) {
    console.error('Error fetching product:', error);
    res.status(500).json({ 
      error: 'Failed to fetch product details', 
      message: error.message 
    });
  }
});

// =====================================================
// GET API - Fetch all categories from Firestore
// =====================================================
app.get('/categories-firestore', async (req, res) => {
  try {
    const categoriesRef = firestore.collection('categories');
    const snapshot = await categoriesRef.get();

    if (snapshot.empty) {
      return res.json([]);
    }

    const categories = [];
    snapshot.forEach(doc => {
      categories.push({
        id: doc.id,
        name: doc.data().name || doc.id,
        ...doc.data()
      });
    });

    res.json(categories);
  } catch (error) {
    console.error('Error fetching categories:', error);
    res.status(500).json({ error: 'Failed to fetch categories' });
  }
});

// =====================================================
// POST API - Add product to cart
// =====================================================
app.post('/cart/add', async (req, res) => {
  try {
    const { userId, productId, quantity } = req.body;
    
    const cartRef = firestore.collection('carts').doc(userId);
    const cartDoc = await cartRef.get();
    
    if (!cartDoc.exists) {
      await cartRef.set({
        items: [{
          productId,
          quantity,
          addedAt: admin.firestore.FieldValue.serverTimestamp()
        }]
      });
    } else {
      await cartRef.update({
        items: admin.firestore.FieldValue.arrayUnion({
          productId,
          quantity,
          addedAt: admin.firestore.FieldValue.serverTimestamp()
        })
      });
    }
    
    res.json({ success: true, message: 'Product added to cart' });
  } catch (error) {
    console.error('Error adding to cart:', error);
    res.status(500).json({ error: 'Failed to add to cart' });
  }
});




//ADD TO CART PAGE
// ================= ADD ADDRESS API =================
app.post('/add-address', async (req, res) => {
  try {
    const { phone, address, isDefault } = req.body;

    if (!phone || !address) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone and address are required' 
      });
    }

    // Validate address fields
    if (!address.street || !address.city || !address.state || !address.pincode) {
      return res.status(400).json({ 
        success: false, 
        message: 'All address fields are required' 
      });
    }

    const addressRef = realtimeDatabase.ref(`addresses/${phone}`);
    
    // Get existing addresses
    const snapshot = await addressRef.once('value');
    const existingAddresses = snapshot.val() || {};
    
    // Generate unique ID for new address
    const addressId = Date.now().toString();
    
    // If this is the first address, make it default
    const shouldBeDefault = Object.keys(existingAddresses).length === 0 || isDefault;
    
    // If setting as default, remove default from other addresses
    if (shouldBeDefault) {
      Object.keys(existingAddresses).forEach(key => {
        existingAddresses[key].isDefault = false;
      });
    }
    
    // Add new address
    existingAddresses[addressId] = {
      id: addressId,
      ...address,
      isDefault: shouldBeDefault,
      createdAt: Date.now()
    };
    
    // Save to database
    await addressRef.set(existingAddresses);
    
    res.json({ 
      success: true, 
      message: 'Address added successfully',
      addressId: addressId
    });
    
  } catch (error) {
    console.error('Error adding address:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error adding address',
      error: error.message 
    });
  }
});

// ================= GET ADDRESSES API =================
app.get('/get-addresses/:phone', async (req, res) => {
  try {
    const { phone } = req.params;
    
    if (!phone) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone number is required' 
      });
    }
    
    const addressRef = realtimeDatabase.ref(`addresses/${phone}`);
    const snapshot = await addressRef.once('value');
    const addressesObj = snapshot.val();
    
    if (!addressesObj) {
      return res.json({ 
        success: true, 
        addresses: [] 
      });
    }
    
    // Convert object to array
    const addresses = Object.values(addressesObj);
    
    // Sort to put default address first
    addresses.sort((a, b) => {
      if (a.isDefault) return -1;
      if (b.isDefault) return 1;
      return 0;
    });
    
    res.json({ 
      success: true, 
      addresses: addresses 
    });
    
  } catch (error) {
    console.error('Error fetching addresses:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error fetching addresses',
      error: error.message 
    });
  }
});

// ================= SET DEFAULT ADDRESS API =================
app.post('/set-default-address', async (req, res) => {
  try {
    const { phone, addressId } = req.body;
    
    if (!phone || !addressId) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone and addressId are required' 
      });
    }
    
    const addressRef = realtimeDatabase.ref(`addresses/${phone}`);
    const snapshot = await addressRef.once('value');
    const addresses = snapshot.val();
    
    if (!addresses || !addresses[addressId]) {
      return res.status(404).json({ 
        success: false, 
        message: 'Address not found' 
      });
    }
    
    // Set all addresses to non-default
    Object.keys(addresses).forEach(key => {
      addresses[key].isDefault = false;
    });
    
    // Set selected address as default
    addresses[addressId].isDefault = true;
    
    // Save to database
    await addressRef.set(addresses);
    
    res.json({ 
      success: true, 
      message: 'Default address updated successfully' 
    });
    
  } catch (error) {
    console.error('Error setting default address:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error setting default address',
      error: error.message 
    });
  }
});

// ================= DELETE ADDRESS API (BONUS) =================
app.delete('/delete-address', async (req, res) => {
  try {
    const { phone, addressId } = req.body;
    
    if (!phone || !addressId) {
      return res.status(400).json({ 
        success: false, 
        message: 'Phone and addressId are required' 
      });
    }
    
    const addressRef = realtimeDatabase.ref(`addresses/${phone}/${addressId}`);
    await addressRef.remove();
    
    res.json({ 
      success: true, 
      message: 'Address deleted successfully' 
    });
    
  } catch (error) {
    console.error('Error deleting address:', error);
    res.status(500).json({ 
      success: false, 
      message: 'Error deleting address',
      error: error.message 
    });
  }
});




//BUY NOW PAGE
app.get("/api/product", (req, res) => {
  res.json(product);
});

/* ================= GET ALL ADDRESSES ================= */
app.get('/api/address', async (req, res) => {
  try {
    const snapshot = await realtimeDatabase.ref('addresses').once('value');
    const addresses = snapshot.val();
    
    res.status(200).json(addresses || {});
  } catch (error) {
    console.error('Error fetching addresses:', error);
    res.status(500).json({ error: 'Failed to fetch addresses' });
  }
});

/* ================= GET SINGLE ADDRESS ================= */
app.get('/api/address/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const snapshot = await realtimeDatabase.ref(`addresses/${id}`).once('value');
    const address = snapshot.val();
    
    if (!address) {
      return res.status(404).json({ error: 'Address not found' });
    }
    
    res.status(200).json({ id, ...address });
  } catch (error) {
    console.error('Error fetching address:', error);
    res.status(500).json({ error: 'Failed to fetch address' });
  }
});

/* ================= CREATE NEW ADDRESS ================= */
app.post('/api/address', async (req, res) => {
  try {
    const { name, phone, address, city, pincode, location } = req.body;
    
    // Validation
    if (!name || !phone || !address) {
      return res.status(400).json({ error: 'Name, phone, and address are required' });
    }
    
    // Create new address with auto-generated ID
    const newAddressRef = realtimeDatabase.ref('addresses').push();
    const addressData = {
      name,
      phone,
      address,
      city: city || '',
      pincode: pincode || '',
      location: location || '',
      createdAt: admin.database.ServerValue.TIMESTAMP
    };
    
    await newAddressRef.set(addressData);
    
    res.status(201).json({
      id: newAddressRef.key,
      ...addressData
    });
  } catch (error) {
    console.error('Error creating address:', error);
    res.status(500).json({ error: 'Failed to create address' });
  }
});

/* ================= UPDATE ADDRESS ================= */
app.put('/api/address/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { name, phone, address, city, pincode, location } = req.body;
    
    // Check if address exists
    const snapshot = await realtimeDatabase.ref(`addresses/${id}`).once('value');
    if (!snapshot.exists()) {
      return res.status(404).json({ error: 'Address not found' });
    }
    
    // Validation
    if (!name || !phone || !address) {
      return res.status(400).json({ error: 'Name, phone, and address are required' });
    }
    
    const updatedData = {
      name,
      phone,
      address,
      city: city || '',
      pincode: pincode || '',
      location: location || '',
      updatedAt: admin.database.ServerValue.TIMESTAMP
    };
    
    await realtimeDatabase.ref(`addresses/${id}`).update(updatedData);
    
    res.status(200).json({
      id,
      ...updatedData
    });
  } catch (error) {
    console.error('Error updating address:', error);
    res.status(500).json({ error: 'Failed to update address' });
  }
});

/* ================= DELETE ADDRESS ================= */
app.delete('/api/address/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Check if address exists
    const snapshot = await realtimeDatabase.ref(`addresses/${id}`).once('value');
    if (!snapshot.exists()) {
      return res.status(404).json({ error: 'Address not found' });
    }
    
    await realtimeDatabase.ref(`addresses/${id}`).remove();
    
    res.status(200).json({ 
      message: 'Address deleted successfully',
      id 
    });
  } catch (error) {
    console.error('Error deleting address:', error);
    res.status(500).json({ error: 'Failed to delete address' });
  }
});



//ADD PRODUCTS IN USERDASHBOARD
app.get("/products", async (req, res) => {
  try {
    const snapshot = await firestore.collection("products").get();
    const products = snapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data(),
    }));
    res.json(products);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});




// ---------------- START SERVER ----------------
app.listen(port, () => {
  console.log("Server running");
});