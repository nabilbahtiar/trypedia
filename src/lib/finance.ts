import { settleSeller } from "@/lib/escrow";
import { randomUUID } from "crypto";
import { pool, query } from "@/lib/db";
export interface WalletRequest { id:string;kind:'TOPUP'|'WITHDRAW';amount:number;status:string;proofUrl:string|null;bankName:string|null;accountNumber:string|null;accountName:string|null;reason:string|null;createdAt:string;expiresAt:string|null;reviewedAt:string|null;transferReference:string|null }
export interface FinanceQueueItem { id:string;kind:'ORDER'|'PURCHASE'|'TOPUP'|'WITHDRAW';name:string;title:string;amount:number;proofUrl:string|null;createdAt:string;bankName?:string;accountNumber?:string;accountName?:string;status:string;reason?:string;transferReference?:string }
export interface FinanceTransaction { transactionId:string;orderId:string;createdAt:string;kind:string;sellerId:string;sellerName:string;buyerId:string;buyerName:string;title:string;paymentMethod:string;totalPayment:number;sellerIncome:number;serviceFee:number;insuranceFee:number;commissionFee:number;voucherDiscount:number }
export interface OrderClaimItem { id:string;orderId:string;productId:string;productTitle:string;productImage:string|null;sellerId:string;sellerName:string;buyerId:string;buyerName:string;buyerEmail:string;buyerPhone:string;buyerVerified:boolean;buyerDocumentType:string|null;hasBuyerIdentityDoc:boolean;handoverPhotos:string[];claimType:'DAMAGED'|'LOST';productBuyPrice:number;requestedAmount:number;description:string;sellerPhotos:string[];status:'PENDING'|'APPROVED'|'REJECTED';adminReason:string|null;reviewedAt:string|null;createdAt:string }
export interface AdminFinanceData { serviceIncome:number;insuranceIncome:number;commissionIncome:number;totalIncome:number;voucherSubsidy:number;claimPayouts:number;netBalance:number;daily:{date:string;service:number;insurance:number;commission:number}[];transactions:FinanceTransaction[];queue:FinanceQueueItem[];claims:OrderClaimItem[] }
export const validProof=(url:unknown):url is string=>typeof url==='string'&&/^\/api\/media\/proofs\/[a-zA-Z0-9_-]+\.(webp|jpg|jpeg|png)$/.test(url);
export async function getWalletRequests(userId:string):Promise<WalletRequest[]>{
 await query(`WITH expired AS (
 UPDATE wallet_requests SET status='EXPIRED' WHERE user_id=$1 AND status='AWAITING_PROOF' AND expires_at<=NOW() RETURNING *
 ) INSERT INTO wallet_transactions(id,user_id,type,amount,description,status,payment_method,created_at)
 SELECT 'tx_'||id,user_id,'TOPUP',amount,'Top up gagal: waktu pembayaran habis','FAILED','QRIS',created_at FROM expired
 ON CONFLICT(id) DO NOTHING`,[userId]);
 const rows=await query(`SELECT id,kind,amount,status,proof_url AS "proofUrl",bank_name AS "bankName",account_number AS "accountNumber",account_name AS "accountName",reason,
 created_at AS "createdAt",expires_at AS "expiresAt",reviewed_at AS "reviewedAt",transfer_reference AS "transferReference" FROM wallet_requests WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`,[userId]);
 return JSON.parse(JSON.stringify(rows.map(row=>({...row,amount:Number(row.amount)}))));
}
export async function getAdminFinance():Promise<AdminFinanceData>{
 const [earnings,orders,purchases,requests,daily,transactions,claimSummary,claimsRows]=await Promise.all([
 query(`SELECT COALESCE(SUM(COALESCE(service_fee,0)+CASE WHEN purchase_payment_status='PAID' THEN COALESCE(purchase_service_fee,0) ELSE 0 END),0) AS service,
 COALESCE(SUM(insurance_fee),0) AS insurance,
 COALESCE(SUM(CASE WHEN (order_type='buy' AND status='SELESAI') OR status='SELESAI_DIBELI' THEN COALESCE(commission_fee,0) ELSE 0 END),0) AS commission,
 COALESCE(SUM(COALESCE(voucher_discount,0)),0) AS voucher_subsidy FROM orders WHERE payment_verified=true AND status IN ('DISEWA','SELESAI','SELESAI_DIBELI')`),
 query(`SELECT o.order_id AS id,'ORDER' AS kind,u.name,o.product_title AS title,o.total_price AS amount,o.payment_proof_url AS "proofUrl",o.created_at AS "createdAt",'PENDING' AS status
 FROM orders o JOIN users u ON u.id=o.user_id WHERE o.payment_method='QRIS' AND NOT o.payment_verified AND o.status='SEDANG_DIKEMAS' AND o.payment_proof_url IS NOT NULL`),
 query(`SELECT o.order_id AS id,'PURCHASE' AS kind,u.name,o.product_title AS title,o.purchase_amount AS amount,o.purchase_payment_proof_url AS "proofUrl",o.created_at AS "createdAt",'PENDING' AS status
 FROM orders o JOIN users u ON u.id=o.user_id WHERE o.status='DISEWA' AND o.purchase_payment_status='PENDING'`),
 query(`SELECT r.id,r.kind,u.name,CASE WHEN r.kind='TOPUP' THEN 'Top Up Saldo' ELSE 'Tarik Saldo' END AS title,r.amount,r.proof_url AS "proofUrl",r.created_at AS "createdAt",r.bank_name AS "bankName",r.account_number AS "accountNumber",r.account_name AS "accountName",r.status,r.reason,r.transfer_reference AS "transferReference"
 FROM wallet_requests r JOIN users u ON u.id=r.user_id WHERE r.status IN ('PENDING','APPROVED','REJECTED') ORDER BY r.created_at DESC LIMIT 200`),
 query(`SELECT TO_CHAR(earned_at AT TIME ZONE 'Asia/Jakarta','YYYY-MM-DD') AS date,SUM(service) AS service,SUM(insurance) AS insurance,SUM(commission) AS commission FROM (
 SELECT COALESCE(rent_started_at,created_at) AS earned_at,COALESCE(service_fee,0) AS service,COALESCE(insurance_fee,0) AS insurance,CASE WHEN order_type='buy' AND status='SELESAI' THEN COALESCE(commission_fee,0) ELSE 0 END AS commission FROM orders
 WHERE payment_verified=true AND status IN ('DISEWA','SELESAI','SELESAI_DIBELI')
 UNION ALL SELECT COALESCE(w.created_at,o.created_at),COALESCE(o.purchase_service_fee,0),0,COALESCE(o.commission_fee,0) FROM orders o
 LEFT JOIN wallet_transactions w ON w.id='purchase_'||o.order_id AND w.user_id=o.user_id
 WHERE o.payment_verified=true AND o.purchase_payment_status='PAID' AND o.status='SELESAI_DIBELI'
 ) revenue GROUP BY 1 ORDER BY 1 DESC LIMIT 30`),
 query(`SELECT * FROM (
 SELECT o.order_id AS "transactionId",o.order_id AS "orderId",o.created_at AS "createdAt",
 CASE WHEN o.order_type='buy' THEN 'Pembelian' ELSE 'Sewa' END AS kind,
 COALESCE(o.seller_id,p.seller_id) AS "sellerId",COALESCE(s.name,o.seller_name) AS "sellerName",
 o.user_id AS "buyerId",COALESCE(b.name,o.user_name) AS "buyerName",o.product_title AS title,o.payment_method AS "paymentMethod",
 COALESCE(o.rental_total_price,o.total_price) AS "totalPayment",
 CASE WHEN o.purchase_payment_status='PAID' THEN COALESCE(o.purchase_rent_paid,o.seller_income) ELSE o.seller_income END AS "sellerIncome",
 COALESCE(o.service_fee,0) AS "serviceFee",COALESCE(o.insurance_fee,0) AS "insuranceFee",
 CASE WHEN o.order_type='buy' AND o.status='SELESAI' THEN COALESCE(o.commission_fee,0) ELSE 0 END AS "commissionFee",
 COALESCE(o.voucher_discount,0) AS "voucherDiscount"
 FROM orders o LEFT JOIN products p ON p.id=o.product_id LEFT JOIN users s ON s.id=COALESCE(o.seller_id,p.seller_id) LEFT JOIN users b ON b.id=o.user_id
 WHERE o.payment_verified=true AND o.status IN ('DISEWA','SELESAI','SELESAI_DIBELI')
 UNION ALL
 SELECT 'purchase_'||o.order_id,o.order_id,COALESCE(w.created_at,o.created_at),'Lanjut Beli',COALESCE(o.seller_id,p.seller_id),COALESCE(s.name,o.seller_name),o.user_id,COALESCE(b.name,o.user_name),o.product_title,o.purchase_payment_method,
 o.purchase_amount,GREATEST(0,o.purchase_amount-COALESCE(o.purchase_service_fee,0)-COALESCE(o.commission_fee,0)),COALESCE(o.purchase_service_fee,0),0,COALESCE(o.commission_fee,0),0
 FROM orders o LEFT JOIN products p ON p.id=o.product_id LEFT JOIN users s ON s.id=COALESCE(o.seller_id,p.seller_id) LEFT JOIN users b ON b.id=o.user_id
 LEFT JOIN wallet_transactions w ON w.id='purchase_'||o.order_id AND w.user_id=o.user_id
 WHERE o.payment_verified=true AND o.purchase_payment_status='PAID' AND o.status='SELESAI_DIBELI'
 ) entries ORDER BY "createdAt" DESC,"transactionId"`),
 query(`SELECT COALESCE(SUM(requested_amount),0) AS payouts FROM order_claims WHERE status='APPROVED'`),
 query(`SELECT c.id,c.order_id AS "orderId",c.product_id AS "productId",
 o.product_title AS "productTitle",o.product_image AS "productImage",
 c.seller_id AS "sellerId",COALESCE(s.name,o.seller_name) AS "sellerName",
 c.buyer_id AS "buyerId",COALESCE(b.name,o.user_name) AS "buyerName",
 COALESCE(b.email,'') AS "buyerEmail",COALESCE(b.phone,'') AS "buyerPhone",
 COALESCE(b.is_verified,false) AS "buyerVerified",
 iv.document_type AS "buyerDocumentType",
 (iv.storage_name IS NOT NULL) AS "hasBuyerIdentityDoc",
 COALESCE(o.handover_photos,'[]'::jsonb) AS "handoverPhotos",
 c.claim_type AS "claimType",c.product_buy_price AS "productBuyPrice",
 c.requested_amount AS "requestedAmount",c.description,
 COALESCE(c.seller_photos,'[]'::jsonb) AS "sellerPhotos",
 c.status,c.admin_reason AS "adminReason",
 c.reviewed_at AS "reviewedAt",c.created_at AS "createdAt"
 FROM order_claims c
 JOIN orders o ON o.order_id=c.order_id
 LEFT JOIN users s ON s.id=c.seller_id
 LEFT JOIN users b ON b.id=c.buyer_id
 LEFT JOIN identity_verifications iv ON iv.user_id=c.buyer_id
 ORDER BY (c.status='PENDING') DESC,c.created_at DESC LIMIT 200`)]);
 const serviceIncome=Number(earnings[0].service),insuranceIncome=Number(earnings[0].insurance),commissionIncome=Number(earnings[0].commission),totalIncome=serviceIncome+insuranceIncome+commissionIncome,voucherSubsidy=Number(earnings[0].voucher_subsidy||0),claimPayouts=Number(claimSummary[0]?.payouts||0),netBalance=totalIncome-claimPayouts-voucherSubsidy;
 const claims:OrderClaimItem[]=JSON.parse(JSON.stringify(claimsRows.map(row=>({...row,productBuyPrice:Number(row.productBuyPrice),requestedAmount:Number(row.requestedAmount),handoverPhotos:Array.isArray(row.handoverPhotos)?row.handoverPhotos:[],sellerPhotos:Array.isArray(row.sellerPhotos)?row.sellerPhotos:[]}))));
 return {serviceIncome,insuranceIncome,commissionIncome,totalIncome,voucherSubsidy,claimPayouts,netBalance,transactions:JSON.parse(JSON.stringify(transactions.map(row=>({...row,totalPayment:Number(row.totalPayment),sellerIncome:Number(row.sellerIncome),serviceFee:Number(row.serviceFee),insuranceFee:Number(row.insuranceFee),commissionFee:Number(row.commissionFee),voucherDiscount:Number(row.voucherDiscount||0)})))),daily:daily.map(row=>({...row,service:Number(row.service),insurance:Number(row.insurance),commission:Number(row.commission)})),queue:JSON.parse(JSON.stringify([...orders,...purchases,...requests].map(row=>({...row,amount:Number(row.amount)})))),claims};
}
export class FinanceError extends Error {constructor(message:string,public status=409){super(message);}}
export async function reviewFinance(adminId:string,kind:string,id:string,decision:string,reason:string,reference:string){
 if(!['ORDER','PURCHASE','TOPUP','WITHDRAW'].includes(kind)||!['APPROVE','REJECT'].includes(decision))throw new FinanceError('Pilihan tidak valid.',400);
 if(decision==='REJECT'&&!reason.trim())throw new FinanceError('Isi alasan penolakan.',400);
 const client=await pool.connect();
 try{await client.query('BEGIN');
 const admin=await client.query("SELECT id FROM users WHERE id=$1 AND role='SUPERADMIN'",[adminId]);if(!admin.rowCount)throw new FinanceError('Akses ditolak.',403);
 let userId:string,message:string;
 if(kind==='TOPUP'||kind==='WITHDRAW'){
  const {rows}=await client.query('SELECT * FROM wallet_requests WHERE id=$1 AND kind=$2 FOR UPDATE',[id,kind]);const req=rows[0];if(!req)throw new FinanceError('Permintaan tidak ditemukan.',404);
  const target=decision==='APPROVE'?'APPROVED':'REJECTED';
  if(req.status===target){await client.query('COMMIT');return;}
  if(req.status!=='PENDING')throw new FinanceError('Permintaan sudah diproses.');
  userId=req.user_id;
  if(kind==='TOPUP'&&decision==='APPROVE'){
   if(!req.proof_url)throw new FinanceError('Bukti pembayaran belum tersedia.');
   await client.query(`INSERT INTO user_wallets(user_id,balance) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET balance=user_wallets.balance+$2,updated_at=NOW()`,[userId,req.amount]);
   await client.query(`INSERT INTO wallet_transactions(id,user_id,type,amount,description,status,payment_method) VALUES($1,$2,'TOPUP',$3,$4,'SUCCESS','QRIS')`,['tx_'+id,userId,req.amount,'Top up disetujui: '+id]);
  }
  if(kind==='TOPUP'&&decision==='REJECT'){
   await client.query(`INSERT INTO wallet_transactions(id,user_id,type,amount,description,status,payment_method,created_at) VALUES($1,$2,'TOPUP',$3,$4,'FAILED','QRIS',$5)`,['tx_'+id,userId,req.amount,'Top up gagal: '+reason,req.created_at]);
  }
  if(kind==='WITHDRAW'){
   if(decision==='REJECT')await client.query('UPDATE user_wallets SET balance=balance+$2,updated_at=NOW() WHERE user_id=$1',[userId,req.amount]);
   await client.query("UPDATE wallet_transactions SET status=$2,description=$3 WHERE id=$1",['tx_'+id,decision==='APPROVE'?'SUCCESS':'FAILED',decision==='APPROVE'?'Penarikan selesai ditransfer ke '+req.bank_name:'Penarikan ditolak; saldo dikembalikan. '+reason]);
  }
  await client.query('UPDATE wallet_requests SET status=$2,reason=$3,transfer_reference=$4,reviewed_at=NOW(),reviewed_by=$5 WHERE id=$1',[id,target,reason||null,reference||null,adminId]);
  message=kind==='TOPUP'?(decision==='APPROVE'?'Top up berhasil. Saldo sudah ditambahkan.':'Top up ditolak: '+reason):(decision==='APPROVE'?'Penarikan selesai. Dana sudah ditransfer ke rekening Anda.':'Penarikan ditolak. Saldo dikembalikan. '+reason);
 }else{
  const {rows}=await client.query(`SELECT o.*,p.seller_id AS resolved_seller FROM orders o LEFT JOIN products p ON p.id=o.product_id WHERE o.order_id=$1 FOR UPDATE OF o`,[id]);const order=rows[0];if(!order)throw new FinanceError('Pesanan tidak ditemukan.',404);userId=order.user_id;
  if(kind==='ORDER'){
   if(order.payment_verified&&decision==='APPROVE'){await client.query('COMMIT');return;}
   if(order.status!=='SEDANG_DIKEMAS'||order.payment_method!=='QRIS'||order.payment_verified||!order.payment_proof_url)throw new FinanceError('Pesanan tidak menunggu verifikasi QRIS.');
   if(decision==='APPROVE')await client.query('UPDATE orders SET payment_verified=true WHERE order_id=$1',[id]);
   else{
    await client.query("UPDATE orders SET status='DIBATALKAN',cancellation_reason=$2 WHERE order_id=$1",[id,'Bukti pembayaran ditolak: '+reason]);
    await client.query(`UPDATE products SET stock=1 WHERE id=$1 AND NOT EXISTS(SELECT 1 FROM orders WHERE product_id=$1 AND status IN ('BELUM_BAYAR','SEDANG_DIKEMAS','DIJADWALKAN_DIKIRIM','DISEWA','SELESAI_DIBELI'))`,[order.product_id]);
   }
  }else{
   if(order.purchase_payment_status==='PAID'&&decision==='APPROVE'){await client.query('COMMIT');return;}
   if(order.status!=='DISEWA'||order.purchase_payment_status!=='PENDING'||!order.purchase_payment_proof_url)throw new FinanceError('Pembelian tidak menunggu verifikasi.');
   if(decision==='REJECT')await client.query(`UPDATE orders SET purchase_payment_status='REJECTED',purchase_amount=NULL,purchase_buy_price=NULL,purchase_rent_paid=NULL,purchase_service_fee=NULL,commission_fee=0,purchase_payment_proof_url=NULL,purchase_rejection_reason=$2 WHERE order_id=$1`,[id,reason]);
   else{
    const amount=Number(order.purchase_amount),sellerAmount=amount-Number(order.purchase_service_fee||0),saleCommission=Number(order.commission_fee||Math.round(Number(order.purchase_buy_price||0)*0.02)),netSellerTarget=Math.max(0,Number(order.seller_income)+sellerAmount-saleCommission),seller=order.resolved_seller||order.seller_id;
    if(!seller||!Number.isFinite(amount)||amount<=0||sellerAmount<0)throw new FinanceError('Nominal pembayaran tidak valid.');
    await settleSeller(client,{...order,seller_id:seller},netSellerTarget);
    await client.query(`INSERT INTO wallet_transactions(id,user_id,type,amount,description,status,payment_method) VALUES($1,$2,'PAYMENT',$3,$4,'SUCCESS','QRIS')`,['purchase_'+id,userId,amount,'Pembelian sewa-milik '+id]);
    await client.query(`UPDATE orders SET status='SELESAI_DIBELI',purchase_payment_status='PAID',total_price=COALESCE(rental_total_price,total_price)+purchase_amount,seller_income=$2,commission_fee=$3 WHERE order_id=$1`,[id,netSellerTarget,saleCommission]);
    await client.query('UPDATE products SET stock=0 WHERE id=$1',[order.product_id]);
   }
  }
  message=decision==='APPROVE'?'Pembayaran QRIS '+id+' telah disetujui.':'Bukti pembayaran '+id+' ditolak: '+reason;
 }
 await client.query('INSERT INTO admin_audit(id,admin_id,kind,target_id,decision,reason) VALUES($1,$2,$3,$4,$5,$6)',['audit_'+randomUUID(),adminId,kind,id,decision,reason||null]);
 await client.query(`INSERT INTO notifications(id,user_id,title,message,href) VALUES($1,$2,$3,$4,$5)`,['ntf_'+randomUUID(),userId,kind==='WITHDRAW'?'Status penarikan saldo':kind==='TOPUP'?'Status top up':'Status pembayaran',message,kind==='ORDER'?'/orders':kind==='PURCHASE'?'/orders/'+encodeURIComponent(id)+'/payment':'/wallet']);
 await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}

export async function reviewClaim(adminId:string,claimId:string,decision:string,reason:string){
 if(!claimId||!['APPROVE','REJECT'].includes(decision))throw new FinanceError('Pilihan tidak valid.',400);
 if(decision==='REJECT'&&!reason.trim())throw new FinanceError('Isi alasan penolakan klaim.',400);
 const client=await pool.connect();
 try{
  await client.query('BEGIN');
  const admin=await client.query("SELECT id FROM users WHERE id=$1 AND role='SUPERADMIN'",[adminId]);
  if(!admin.rowCount)throw new FinanceError('Akses ditolak.',403);
  const {rows}=await client.query(
   `SELECT c.*,o.product_id AS ord_product_id,o.product_title FROM order_claims c JOIN orders o ON o.order_id=c.order_id WHERE c.id=$1 FOR UPDATE OF c,o`,
   [claimId]
  );
  const claim=rows[0];
  if(!claim)throw new FinanceError('Pengajuan klaim tidak ditemukan.',404);
  const target=decision==='APPROVE'?'APPROVED':'REJECTED';
  if(claim.status===target){await client.query('COMMIT');return;}
  if(claim.status!=='PENDING')throw new FinanceError('Pengajuan klaim sudah diproses.');
  const amount=Number(claim.requested_amount);
  const label=claim.claim_type==='LOST'?'barang hilang/dicuri':'barang rusak';
  if(decision==='APPROVE'){
   await client.query(
    `INSERT INTO user_wallets(user_id,balance) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET balance=user_wallets.balance+$2,updated_at=NOW()`,
    [claim.seller_id,amount]
   );
   await client.query(
    `INSERT INTO wallet_transactions(id,user_id,type,amount,description,status,payment_method) VALUES($1,$2,'INCOME',$3,$4,'SUCCESS','Klaim Proteksi TryPedia') ON CONFLICT(id) DO NOTHING`,
    ['claim_'+claim.id,claim.seller_id,amount,`Pencairan klaim ${label} pesanan ${claim.order_id}`]
   );
   if(claim.claim_type==='LOST'){
    await client.query(
     `INSERT INTO user_wallets(user_id,balance) VALUES($1,-($2::numeric)) ON CONFLICT(user_id) DO UPDATE SET balance=user_wallets.balance-($2::numeric),updated_at=NOW()`,
     [claim.buyer_id,amount]
    );
    await client.query(
     `INSERT INTO wallet_transactions(id,user_id,type,amount,description,status,payment_method) VALUES($1,$2,'PAYMENT',$3,$4,'SUCCESS','Klaim Proteksi TryPedia') ON CONFLICT(id) DO NOTHING`,
     ['claim_penalty_'+claim.id,claim.buyer_id,amount,`Potongan denda klaim barang hilang/dicuri pesanan ${claim.order_id}`]
    );
    await client.query("UPDATE orders SET status='SELESAI' WHERE order_id=$1",[claim.order_id]);
    await client.query('UPDATE products SET stock=0 WHERE id=$1',[claim.ord_product_id]);
   }
  }
  await client.query(
   'UPDATE order_claims SET status=$2,admin_reason=$3,reviewed_at=NOW(),reviewed_by=$4 WHERE id=$1',
   [claim.id,target,decision==='REJECT'?reason.trim():null,adminId]
  );
  await client.query(
   'INSERT INTO admin_audit(id,admin_id,kind,target_id,decision,reason) VALUES($1,$2,$3,$4,$5,$6)',
   ['audit_'+randomUUID(),adminId,'CLAIM',claim.id,decision,reason.trim()||null]
  );
  await client.query(
   `INSERT INTO notifications(id,user_id,title,message,href) VALUES($1,$2,$3,$4,$5),($6,$7,$8,$9,$10)`,
   [
    'ntf_'+randomUUID(),
    claim.seller_id,
    'Status Klaim Barang',
    decision==='APPROVE'
     ? `Klaim ${label} pesanan ${claim.order_id} disetujui. Dana sebesar Rp ${amount.toLocaleString('id-ID')} telah masuk ke saldo dompet Anda.`
     : `Klaim ${label} pesanan ${claim.order_id} ditolak: ${reason.trim()}`,
    '/seller?tab=orders',
    'ntf_'+randomUUID(),
    claim.buyer_id,
    'Keputusan Klaim Pesanan',
    decision==='APPROVE'
     ? (claim.claim_type==='LOST'
        ? `Klaim barang hilang/dicuri pesanan ${claim.order_id} disetujui admin. Saldo dompet Anda dipotong sebesar Rp ${amount.toLocaleString('id-ID')}.`
        : `Klaim ${label} untuk pesanan ${claim.order_id} telah disetujui admin.`)
     : `Klaim ${label} untuk pesanan ${claim.order_id} ditolak admin.`,
    decision==='APPROVE'&&claim.claim_type==='LOST'?'/wallet':'/orders',
   ]
  );
  await client.query('COMMIT');
 }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
}
