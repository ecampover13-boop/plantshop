-- PlantShop · Esquema DDL + datos semilla (PostgreSQL / pgAdmin)
-- Admin: ejecuta  npm run seed:admin  (admin@plantshop.com / Admin123!)
-- 1. USUARIOS
CREATE TABLE users (
    id SERIAL PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) UNIQUE NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    phone VARCHAR(30),
    address TEXT,
    city VARCHAR(100),
    postal_code VARCHAR(20),
    role VARCHAR(20) NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- 2. CATEGORÍAS
CREATE TABLE categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(100) UNIQUE NOT NULL,
    slug VARCHAR(120) UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- 3. PRODUCTOS
CREATE TABLE products (
    id SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    name VARCHAR(150) NOT NULL,
    description TEXT NOT NULL,
    care_instructions TEXT,
    price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
    stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
    image_url VARCHAR(255) NOT NULL DEFAULT '/img/product/product_1.png',
    is_featured BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- 4. CARRITO
CREATE TABLE cart_items (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
    added_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT unique_user_product_cart UNIQUE (user_id, product_id)
);
-- 5. ÓRDENES
CREATE TABLE orders (
    id SERIAL PRIMARY KEY,
    tracking_number VARCHAR(50) UNIQUE NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    total_amount NUMERIC(10, 2) NOT NULL CHECK (total_amount >= 0),
    status VARCHAR(30) NOT NULL DEFAULT 'Confirmed'
        CHECK (status IN ('Confirmed', 'Shipped', 'Delivered', 'Cancelled')),
    shipping_address TEXT NOT NULL,
    shipping_city VARCHAR(100) NOT NULL,
    shipping_postal_code VARCHAR(20) NOT NULL,
    contact_phone VARCHAR(30) NOT NULL,
    payment_method VARCHAR(50) DEFAULT 'Credit Card',
    shipped_at TIMESTAMP WITH TIME ZONE,
    delivered_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- 6. DETALLE DE ÓRDENES
CREATE TABLE order_items (
    id SERIAL PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    unit_price NUMERIC(10, 2) NOT NULL CHECK (unit_price >= 0),
    subtotal NUMERIC(10, 2) GENERATED ALWAYS AS (quantity * unit_price) STORED
);
-- 7. MENSAJES DE CONTACTO
CREATE TABLE contact_messages (
    id SERIAL PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    subject VARCHAR(200) NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- 8. NEWSLETTER
CREATE TABLE newsletter_subscribers (
    id SERIAL PRIMARY KEY,
    email VARCHAR(150) UNIQUE NOT NULL,
    subscribed_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
-- ÍNDICES
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_price ON products(price);
CREATE INDEX idx_orders_user ON orders(user_id);
CREATE INDEX idx_orders_tracking ON orders(tracking_number);
CREATE INDEX idx_orders_status ON orders(status);
CREATE INDEX idx_cart_user ON cart_items(user_id);

-- ===== DATOS SEMILLA =====
INSERT INTO categories (name, slug, description) VALUES
('Florales y aromáticas','florales-y-aromaticas','Colección de florales y aromáticas'),
('Follaje decorativo','follaje-decorativo','Colección de follaje decorativo'),
('Plantas de paz','plantas-de-paz','Colección de plantas de paz'),
('Purificadoras de aire','purificadoras-de-aire','Colección de purificadoras de aire'),
('Colgantes','colgantes','Colección de colgantes'),
('Fáciles de cuidar','faciles-de-cuidar','Colección de fáciles de cuidar'),
('Plantas de gran porte','plantas-de-gran-porte','Colección de plantas de gran porte'),
('Suculentas','suculentas','Colección de suculentas'),
('Tropicales','tropicales','Colección de tropicales'),
('Plantas de aire','plantas-de-aire','Colección de plantas de aire');

INSERT INTO products (category_id,name,description,care_instructions,price,stock,image_url,is_featured) VALUES
(1,'Begonia','They have one big advantage over many other indoor plants, the endless variety in shapes and colours. Another big advantage of Begonias, they are pest resistant compared to other plants.','Luz brillante indirecta, riego moderado y buena ventilación.',20.00,20,'/img/product/product_1.png',TRUE),
(2,'African Violet','One of the beautiful plants that bloom flowers in a range of colours including purple,pink,and white.','Luz filtrada, sustrato húmedo sin encharcar, humedad ambiental media.',18.00,25,'/img/product/product_2.png',TRUE),
(1,'Jasmine','The sweetly-scented jasmine flower will fill your room with its heady scent. Despite being a vine that is usually grown outdoors, some jasmine varieties can be grown indoors as well.','Luz brillante indirecta, riego moderado y buena ventilación.',22.00,30,'/img/product/product_3.png',TRUE),
(2,'Polka Dot Plant','They are also known as Freckle Faceplants. With attractive foliage, they come in a range of colors including green, cream, pink, and red.','Luz filtrada, sustrato húmedo sin encharcar, humedad ambiental media.',12.00,15,'/img/product/product_4.png',TRUE),
(2,'Prayer Plant','The plant''s holy name is because the leaves tend to fold in at night, resembling praying hands.','Luz filtrada, sustrato húmedo sin encharcar, humedad ambiental media.',15.00,32,'/img/product/product_5.png',TRUE),
(3,'Creeping Fig','The most popular pick out of the entire Ficus genus is Creeping fig. It has thick leafed vines that look great in hanging baskets.','Luz media a baja; riega cuando la capa superior del sustrato esté seca.',27.00,16,'/img/product/product_6.png',TRUE),
(3,'Peace Lily','This plant blooms in spring with long-lasting flower stalks that dangle gracefully over the foliage when it is used in a mass display.','Luz media a baja; riega cuando la capa superior del sustrato esté seca.',14.00,36,'/img/product/product_7.png',TRUE),
(4,'Snake Plant','This plant is also known as Sansevieria or mother-in-law''s tongue. They are adaptive to any place. The snake plant, which purifies the air, is an ideal plant for newbies.','Tolera poca luz; riega cada 2–3 semanas y evita el exceso de agua.',22.00,18,'/img/product/product_8.png',TRUE),
(4,'Spider Plant','The plant has got this creepy-crawly name because of its slender leaves spilling over and creating other little plantlets.','Tolera poca luz; riega cada 2–3 semanas y evita el exceso de agua.',24.00,30,'/img/product/product_9.png',FALSE),
(4,'Aloe vera','This plant is a gift for the skin. This stemless succulent is well known for its healing and air purification properties.','Tolera poca luz; riega cada 2–3 semanas y evita el exceso de agua.',28.00,50,'/img/product/product_10.png',FALSE),
(5,'English Ivy','The English Ivy is a versatile plant that looks great when you grow them in a tiny pot. Their beautiful vines spill out the side, creating a wonderful display.','Déjala colgar en luz indirecta; riega al secarse el primer centímetro.',17.00,19,'/img/product/product_11.png',FALSE),
(5,'String Of Pearls','This pearl-like foliage hangs over its pot and makes an eye-catching piece of decor for all of your guests.','Déjala colgar en luz indirecta; riega al secarse el primer centímetro.',29.00,42,'/img/product/product_12.png',FALSE),
(6,'Calathea Beauty Star','We have lots of Calathea small indoor plants for you to choose from, and most of them have gorgeous foliage that will certainly add beauty to your home.','Muy resistente: riego esporádico, luz variada y abono ligero en primavera.',28.00,15,'/img/product/product_13.png',FALSE),
(6,'Zeni ZZ','This is a dwarf variety of the famous Zamioculcas Zamiifolia plant. Moreover, it only gets about 2 feet tall on maturity.','Muy resistente: riego esporádico, luz variada y abono ligero en primavera.',20.00,32,'/img/product/product_14.png',FALSE),
(6,'Lucky Bamboo','These Lucky bamboo plants, with eye-catching shapes, swirls, or braided stalks, can also be trained to grow straight as an arrow with simple, little floppy green leaves that adorn the stalks.','Muy resistente: riego esporádico, luz variada y abono ligero en primavera.',12.00,40,'/img/product/product_15.png',FALSE),
(6,'African Violet','This plant is famous for its coin-shaped, round green leaves. In Chinese culture, it is given as a gift to people and why shouldn''t it be, after all, it can transform any space completely!','Muy resistente: riego esporádico, luz variada y abono ligero en primavera.',21.00,35,'/img/product/product_16.png',FALSE),
(6,'Pothos','This small plant has an attractive vine and heart-shaped leaves. You can grow this tiny one in a hanging basket or place it on your shelf or bookcase.','Muy resistente: riego esporádico, luz variada y abono ligero en primavera.',8.00,36,'/img/product/product_17.png',FALSE),
(6,'Asparagus Fern','It looks wonderful when paired with small, light-colored pots which will contrast against the green leaves.','Muy resistente: riego esporádico, luz variada y abono ligero en primavera.',13.00,25,'/img/product/product_18.png',FALSE),
(7,'Rubber Plant','Rubber trees can reach 10 feet in height. However, trimming their branches and leaves regularly will make them smaller.','Mucha luz indirecta, hojas limpias y riego profundo semanal.',21.00,26,'/img/product/product_19.png',FALSE),
(7,'Fiddle leaf fig','With its glossy, dark leaves, the fiddle leaf fig acts as an extra statement piece to any room.','Mucha luz indirecta, hojas limpias y riego profundo semanal.',24.00,12,'/img/product/product_20.png',FALSE),
(7,'Giant bird of paradise','The giant bird of paradise plant has tall stems with banana-like leaves. Flowers can bloom, but unfortunately, they don''t appear indoors.','Mucha luz indirecta, hojas limpias y riego profundo semanal.',26.00,24,'/img/product/product_21.png',FALSE),
(7,'Bamboo palm','The bamboo palm is pet friendly. So, your green friend and a furry friend can stay together.','Mucha luz indirecta, hojas limpias y riego profundo semanal.',9.00,45,'/img/product/product_22.png',FALSE),
(7,'Heartleaf philodendron','This plant likes to climb and makes a great hanging plant.  It is incredibly hard to kill this plant, isn''t it a piece of good news for new plant parents ?','Mucha luz indirecta, hojas limpias y riego profundo semanal.',9.00,45,'/img/product/product_23.png',FALSE),
(7,'Monstera','This Swiss Cheese plant has two sad news for you, they are poisonous and pricey.','Mucha luz indirecta, hojas limpias y riego profundo semanal.',17.00,50,'/img/product/product_24.png',FALSE),
(8,'Echeverias','Echeverias features foliage that forms a rosette shape. Also, you can get many colors in Echeveria including, purple, pink, red, blues, and even teals.','Pleno sol o luz muy intensa; riega poco y usa sustrato arenoso.',16.00,38,'/img/product/product_25.png',FALSE),
(8,'Lithops','They are also known as “living stones”, as they closely resemble pebbles and small stones.Due to their deceiving appearance, lithops will dazzle your guests!','Pleno sol o luz muy intensa; riega poco y usa sustrato arenoso.',18.00,32,'/img/product/product_26.png',FALSE),
(8,'Haworthia','A real stand-out succulent plant, the striped appearance of the zebra Haworthia looks amazing. This slow-growing plant grows more than 6-8 inches in height. In addition, Haworthia is an ideal indoor plant to squeeze into tiny nooks.','Pleno sol o luz muy intensa; riega poco y usa sustrato arenoso.',13.00,29,'/img/product/product_27.png',FALSE),
(9,'Bromeliads','One of the beautiful plants that bloom flowers in a range of colours including purple, pink, and white.','Calor, humedad alta y luz suave; pulveriza las hojas con frecuencia.',22.00,30,'/img/product/product_28.png',FALSE),
(9,'Baby Tears','Baby Tears tolerate a range of light conditions, so they grow well on a windowsill or in a darker corner. Being a succulent, well-draining potting mix and irregular watering is important to keep this plant in good health.','Calor, humedad alta y luz suave; pulveriza las hojas con frecuencia.',18.00,40,'/img/product/product_29.png',FALSE),
(10,'Giant Air Plant','The plant''s main requirement is bright, filtered light, so a spot on the patio or deck where it will receive indirect sunlight would be the best choice.','Sumerge 10 minutos cada semana, sécala bien y mantenla con luz brillante.',22.00,32,'/img/product/product_30.png',FALSE),
(10,'Sky Plant','They are always happiest with some fresh airflow and nutrients from the air. While they can survive indoors, they will be happiest in an open window.','Sumerge 10 minutos cada semana, sécala bien y mantenla con luz brillante.',20.00,45,'/img/product/product_31.png',FALSE),
(10,'Bulbosa Belize','This air plant has long twisted curly leaves grown from a large bulbous base. Its leaves can turn from green to bright red when the Bulbosa is about to bloom beautiful tubular bright purple flowers.','Sumerge 10 minutos cada semana, sécala bien y mantenla con luz brillante.',25.00,35,'/img/product/product_32.png',FALSE);

INSERT INTO newsletter_subscribers (email) VALUES ('demo@plantshop.com');
ALTER TABLE products ADD CONSTRAINT stock_no_negativo CHECK (stock >= 0);
